# -*- coding: utf-8 -*-
"""本地最小闭环：ingest M01 前 N 轮 -> 取 3 道 cutoff<=N 的开发题 retrieve。

用法（bundled python）：
    cd benchmark-2.2
    PYTHONPATH=harness PYTHONIOENCODING=utf-8 <python> ../smoke.py --turns 300
不需要官方网关：只验证 sidecar 协议与耗时。
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "cmb", "benchmark-2.2", "dataset")


def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=DATA)
    ap.add_argument("--persona", default="M01")
    ap.add_argument("--turns", type=int, default=300)
    ap.add_argument("--questions", type=int, default=3)
    args = ap.parse_args()

    from bench22.systems_puppet import PuppetMemory  # noqa: E402

    hist = read_jsonl(os.path.join(args.data, "histories", "%s.jsonl" % args.persona))
    exams = read_jsonl(os.path.join(args.data, "exam-inputs.jsonl"))
    turns = [t for t in hist if int(t.get("轮次", 0)) <= args.turns]
    qs = [q for q in exams if q["persona"] == args.persona and int(q["cutoff_turn"]) <= args.turns][: args.questions]
    if not qs:
        print("没有 cutoff<=%d 的开发题，试试更大的 --turns" % args.turns)
        return 2

    t0 = time.time()
    sysm = PuppetMemory(None)
    print("adapter: %s | mem_dir: %s" % (sysm.name, sysm.mem_dir))

    ti = time.time()
    for t in turns:
        sysm.ingest(t)
    print("ingest %d 轮，%.2fs（%.1f ms/轮）" % (len(turns), time.time() - ti, (time.time() - ti) * 1000 / max(1, len(turns))))

    ok = True
    for q in qs:
        ts = time.time()
        r = sysm.retrieve(q["question"], q["now"], q["cutoff_turn"], q.get("id"))
        ms = (time.time() - ts) * 1000
        print("\n--- %s | cutoff=%s | prompt %d 字 | %.1f ms" % (q["id"], q["cutoff_turn"], len(r.prompt), ms))
        print("问：" + q["question"].replace("\n", " / ")[:80])
        print("记忆文本前 200 字：" + (r.prompt[:200].replace("\n", " / ") if r.prompt else "(空)"))
        if ms > 100:
            print("!! 单题超过 100ms")
            ok = False

    st = sysm.stats()
    print("\nstats:", json.dumps(st, ensure_ascii=False))
    print("总耗时 %.2fs" % (time.time() - t0))
    sysm.close()
    print("smoke:", "ok" if ok else "slow")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())