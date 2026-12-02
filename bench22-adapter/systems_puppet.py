# -*- coding: utf-8 -*-
"""dsh-puppet-memory adapter for Bench 2.2.

Wraps the Node sidecar (sidecar.mjs) over stdin/stdout JSON lines. The sidecar owns the
memory implementation; this class only translates the harness protocol:

    ingest(turn)                          -> {"op":"ingest","turn":{...}}
    retrieve(question, now, cutoff_turn)  -> {"op":"retrieve",...} -> {"prompt": "..."}
    mark()                                -> {"op":"mark"} -> {"token": {...}}
    rewind(token)                         -> {"op":"rewind","token":{...}}

No model calls are made by the system itself, so nothing is metered beyond the prompt
text the harness bills (Retrieval.prompt).
"""
import atexit
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time

from .systems import Retrieval, System

# 本地开发默认值；评测环境用 BENCH22_SIDECAR / BENCH22_NODE 覆盖
# 参赛版：sidecar 与本文件同目录（干净检出可直接跑）
DEFAULT_SIDECAR = os.environ.get(
    "BENCH22_SIDECAR", str(Path(__file__).resolve().parent / "sidecar.mjs")
) if "Path" in globals() else os.environ.get("BENCH22_SIDECAR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "sidecar.mjs"))

# 历史 JSONL 的中文字段名
F_TURN, F_TIME, F_USER, F_ASSIST = "轮次", "逻辑时间", "用户消息", "助手回复"


class SidecarError(RuntimeError):
    pass


class _Sidecar:
    """One Node process holding one isolated memory directory."""

    def __init__(self, mem_dir, sidecar=DEFAULT_SIDECAR, node=None, boot_timeout=30):
        node = node or os.environ.get("BENCH22_NODE") or shutil.which("node")
        if not node:
            raise SidecarError("找不到 node；设 BENCH22_NODE 指向 node 可执行文件")
        if not os.path.exists(sidecar):
            raise SidecarError("找不到 sidecar：%s（设 BENCH22_SIDECAR）" % sidecar)
        self.mem_dir = mem_dir
        self.proc = subprocess.Popen(
            [node, sidecar, "--dir=" + mem_dir],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", bufsize=1,
        )
        self.lock = threading.Lock()
        self.turns = 0
        atexit.register(self.close)
        # 启动握手：stats 能回就说明 sidecar 起来了
        t0 = time.time()
        while True:
            r = self.call({"op": "stats"})
            if r.get("ok"):
                break
            if time.time() - t0 > boot_timeout:
                raise SidecarError("sidecar 启动超时：" + str(r)[:200])
            time.sleep(0.2)

    def call(self, req):
        with self.lock:
            if self.proc.poll() is not None:
                err = self.proc.stderr.read()[:500] if self.proc.stderr else ""
                raise SidecarError("sidecar 已退出：%s %s" % (self.proc.returncode, err))
            self.proc.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
            self.proc.stdin.flush()
            line = self.proc.stdout.readline()
            if not line:
                err = self.proc.stderr.read()[:500] if self.proc.stderr else ""
                raise SidecarError("sidecar 无响应：" + err)
            try:
                return json.loads(line)
            except Exception as e:  # noqa
                raise SidecarError("sidecar 返回不是 JSON：%s / %s" % (line[:200], e))

    def close(self):
        if getattr(self, "proc", None) is None or self.proc.poll() is not None:
            return
        try:
            self.call({"op": "close"})
        except Exception:  # noqa
            pass
        try:
            self.proc.wait(timeout=5)
        except Exception:  # noqa
            self.proc.kill()


class PuppetMemory(System):
    """dsh-puppet-memory 参赛适配器：DSH 插件的记忆层 + Node 侧车。"""

    name = "dsh-puppet-memory"

    def __init__(self, gateway=None, mem_dir=None, sidecar=DEFAULT_SIDECAR, node=None):
        self.gateway = gateway
        self.mem_dir = mem_dir or tempfile.mkdtemp(prefix="puppet-mem22-")
        self.side = _Sidecar(self.mem_dir, sidecar=sidecar, node=node)
        self.turns = 0
        self.calls = {"ingest": 0, "retrieve": 0, "mark": 0, "rewind": 0}

    # ---- protocol -------------------------------------------------------
    def ingest(self, turn):
        t = {
            "turn": turn.get("turn", turn.get(F_TURN, self.turns)),
            "time": turn.get("time", turn.get(F_TIME, "")),
            "user": turn.get("user", turn.get(F_USER, "")),
            "assistant": turn.get("assistant", turn.get(F_ASSIST, "")),
        }
        r = self.side.call({"op": "ingest", "turn": t})
        if not r.get("ok"):
            raise SidecarError("ingest 失败：" + str(r)[:200])
        self.turns = r.get("turns", self.turns + 1)
        self.calls["ingest"] += 1

    def retrieve(self, question, now, cutoff_turn, item_id=None):
        r = self.side.call({"op": "retrieve", "question": question, "now": now, "cutoff": cutoff_turn})
        if not r.get("ok"):
            raise SidecarError("retrieve 失败：" + str(r)[:200])
        self.calls["retrieve"] += 1
        prompt = (r.get("prompt") or "").strip()
        used = []
        for x in (r.get("used_turns") or []):
            try:
                n = int(x)
            except (TypeError, ValueError):
                continue
            if cutoff_turn is None or n <= int(cutoff_turn):
                used.append(n)
        return Retrieval(prompt=prompt, used_turns=used, meta={"mem_dir": self.mem_dir, "chars": len(prompt)})

    def mark(self):
        r = self.side.call({"op": "mark"})
        self.calls["mark"] += 1
        return r.get("token") or {}

    def rewind(self, token):
        r = self.side.call({"op": "rewind", "token": token or {}})
        self.calls["rewind"] += 1
        if not r.get("ok"):
            raise SidecarError("rewind 失败：" + str(r)[:200])

    def close(self):
        self.side.close()

    def stats(self):
        return {"turns": self.turns, "calls": dict(self.calls), "mem_dir": self.mem_dir}
