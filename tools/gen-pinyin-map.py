# 生成 pinyin-map.json（同音表）：只收本机记忆里出现过的专名用字，不是全量拼音字典。
# 为什么要它就够：错字集中在特定事物（人名/梗/术语），普通字懒得起错。
# 依赖：pip install pypinyin。改了专名（relations/user）之后重跑一次，再同步到 profile。
# 用法：python tools/gen-pinyin-map.py > pinyin-map.json
import json, re, sys, os
from pypinyin import lazy_pinyin

MEM = os.environ.get("DSH_MEMORY_DIR") or os.path.expanduser("~/.dsh/memory")
base = os.path.join(MEM, "behavior")
terms = []
for name in ("relations.jsonl", "user.jsonl"):
    p = os.path.join(base, name)
    if not os.path.exists(p):
        continue
    with open(p, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                o = json.loads(line)
            except Exception:
                continue
            for k in ("keyword", "title", "term", "name"):
                v = o.get(k)
                if v:
                    terms.append(str(v))
chars = sorted({c for t in terms for c in t if "\u4e00" <= c <= "\u9fff"})
out = {}
for c in chars:
    p = lazy_pinyin(c)
    if p and re.fullmatch(r"[a-z]+", p[0]):
        out[c] = p[0]
sys.stdout.buffer.write(json.dumps(out, ensure_ascii=False).encode("utf-8"))