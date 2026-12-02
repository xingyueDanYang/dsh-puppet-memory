#!/usr/bin/env node
// sidecar v4 = v3 + 规则抽取到期事项（零模型）：ingest 时把「带日期的承诺/约定/计划」抽出来，retrieve 时按题目 now 判定今天到期/逾期
// v6 = v4 + 时间锚检索（问句相对时间 -> 日期区间 -> 按轮次逻辑时间过滤）+ 邻轮扩展（命中前后各 1 轮）。
//   解析：昨天/前天/大前天、上周X/这周X/周X、N天前、N号/N月N日、月底/月初、上个月、刚才/今早/昨晚；
//         那天/那次/上回 是事件指代，用问句 bigram 在历史里找最匹配的一条取日期（启发式，命中率有限）。
//   检索：逻辑时间落在 [锚点-容差, 锚点+容差]（日级 ±1，时刻级 ±0）；区间内多命中时按问句 bigram 命中数排序。
//   预算：到期块 -> 时间锚(<=360) -> 最近 6 轮(<=520) -> 关键词/主体(剩余)，总长 <=1500 硬上限。
//   无时间锚时与 v4 走同一条代码路径（time_anchor_check.py 的 D 项验证 prompt 逐字节一致）。
//   环境变量仅供复现实验（默认即选定配置）：SIDE_V6_DEICTIC / DEICTIC_MIN / TIME_CAP / ANCHORS / NEIGHBORS
//
// v16 = v9 + 代称/代词展开 + 实体共现（零模型，2026-11-26）。三块：
//  (a) 实体学习（ingest 期）：候选发现（2 字窗口统计 n/宾语位/主语位/敬称/重叠）→ 名字定型
//      （「X是《Y》的角色」「我家猫叫X」「X是我妈」「我妈叫X」直接进高置信表）；
//      名字定型后，把「它/她/他」在不含实名的轮次里归给最近焦点实体（权重 2），
//      问句里只有代词时，也回指最近提到的实体（代词展开）。
//      于是「露米是《蓝色星原》的角色」和隔几轮的「她说腰疼」能挂到同一个人身上。
//  (b) 实体共现事实：同一轮里实体与作品/宠物共现 → 建 {主体, 关系, 对象, 轮次}（出处/身份/关系）。
//  (c) 检索：问句命中实体（或代词回指）时，先放【实体：X】块——关系事实 + 该实体最相关的
//      1-2 个旧轮（按问句内容 bigram、属性词命中、数字加权，越近加分）；并加一层
//      「稀有词 idf 轮次检索」，问句里少见但确实出现过的词逐个取轮次，解决多词交集落空。
//   另外修了最近轮窗口的截断方向：原来从最早往最晚填，预算一满就把最新的几轮挤掉，现在先保最新。
//   到期块表头带上「今天=YYYY-MM-DD」，减少把过去到期日当成今天的日期错。
//   实验开关（默认即选定配置）：V16_ENT / V16_IDF / V16_ENT_CAP / V16_REC_CAP / V16_ENT_TOP /
//     V16_NAME_OBJ / V16_IDF_RARE / V16_RECB / V16_PRON_FAR / V16_PRON_W / V16_RECENT_N /
//     V16_REC_FIRST / V16_TODAY / V16_DUE_TODAY / V16_DUE2 / V16_NB
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
const dirArg = process.argv.find((a) => a.startsWith("--dir="));
const MEM = dirArg ? dirArg.split("=").slice(1).join("=") : "";
if (!MEM) { console.error("缺 --dir"); process.exit(2); }
for (const d of ["behavior/diary", "deep", "state"]) fs.mkdirSync(path.join(MEM, d), { recursive: true });
process.env.DSH_MEMORY_DIR = MEM;
// 参赛版：插件副本随仓库提交，路径相对本文件
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUG = path.join(HERE, "vendor", "dsh-puppet-memory");
const toUrl = (p) => pathToFileURL(p).href;
const plugin = await import(toUrl(path.join(PLUG, "index.js")));
const when = await import(toUrl(path.join(PLUG, "when.js")));
const { searchMemory } = plugin;
let calendar = null;
try { calendar = JSON.parse(fs.readFileSync(path.join(PLUG, "calendar-table.json"), "utf8")); } catch { calendar = null; }
const diaryFile = path.join(MEM, "behavior", "diary", "bench.jsonl");
const dueFile = path.join(MEM, "deep", "due.jsonl");
const turns = [];
const dueRows = [];
// ===== v16 实体层（零模型）：候选发现 → 名字定型 → 代词展开 → 实体索引 + 关系事实 =====
const V16_CAP = Number(process.env.V16_CAP || 3500);
const V16_ENT_CAP = Number(process.env.V16_ENT_CAP || 300);
const V16_REC_CAP = Number(process.env.V16_REC_CAP || 420);
const V16_ENT_TOP = Number(process.env.V16_ENT_TOP || 2);
const V16_NAME_OBJ = Number(process.env.V16_NAME_OBJ || 3);
const V16_IDF_RARE = Number(process.env.V16_IDF_RARE || 6);
const V16_RECB = process.env.V16_RECB === "1";
const V16_PRON_FAR = Number(process.env.V16_PRON_FAR || 0);
const V16_RECENT_N = Number(process.env.V16_RECENT_N || 6);
const V16_REC_FIRST = process.env.V16_REC_FIRST !== "0";
const V16_PRON_W = Number(process.env.V16_PRON_W || 2);
const PRON = /[她他它]/;
const PRON_IT = /它/;
const NAMEBAD_HEAD = "我你您他她它这那就都还也不没很太再又已会要说想看来到上下的是有个吧呢啊什么怎样一两几多好咱谁每各该把被从对给和跟与同向于为以而且并或如虽因所但只可更最挺真";
const NAMEBAD_TAIL = "的了着过吧呢啊吗嘛们";
const COMMON = new Set(("今天 明天 昨天 后天 前天 现在 刚才 那个 这个 什么 怎么 为什么 可以 我们 你们 他们 她们 它们 就是 没有 知道 觉得 不是 但是 所以 因为 如果 时候 一下 还是 真的 好像 已经 然后 自己 东西 一点 有点 这么 那么 这里 那里 事情 时间 上班 下班 工作 回家 睡觉 起来 出去 回来 吃饭 公司 之类 一样 这种 那种 这样 那样 多少 几个 一个 两个 三个 地方 意思 感觉 其实 应该 肯定 可能 大概 差不多 还有 不过 反正 要是 只要 虽然 于是 结果").split(" "));
const NAME_BAD2 = new Set(("老婆 老公 老家 老人 老实 老是 小伙 小时 小心 小声 小费 小事 小票 小店 小吃 小菜 小结 小姐").split(" "));
const HON = "姐哥叔姨总嫂婶奶爷婆";
const OBJ_PRE = "给跟和让对被问叫找帮谢陪催替向约等";
const SUBJ_NEXT = "的说问还真又已经在要会";
const candStats = new Map();
const RELFACTS = [];
const relSeen = new Set();
const workSet = new Set();
const petSet = new Set();
function addRel(sub, attr, state, rec) {
  if (!sub || !state) return;
  const k = sub + "|" + attr + "|" + state;
  if (relSeen.has(k)) return;
  relSeen.add(k);
  RELFACTS.push({ sub: sub, attr: attr, state: state, turn: rec.turn, time: rec.time });
}
function bumpCand(name, turn, kind) {
  const s = candStats.get(name) || { n: 0, subj: 0, obj: 0, hon: 0, red: 0, rel: 0, first: turn, last: turn };
  s.n++; if (kind === "rel") s.rel++;
  s.last = turn;
  candStats.set(name, s);
}
function scanCands(text, turn) {
  for (const run of String(text || "").match(/[\u4e00-\u9fa5]{2,}/g) || []) {
    for (let i = 0; i + 2 <= run.length; i++) {
      const bg = run.slice(i, i + 2);
      if (COMMON.has(bg) || NAME_BAD2.has(bg)) continue;
      if (NAMEBAD_HEAD.includes(bg[0]) || NAMEBAD_TAIL.includes(bg[1])) continue;
      const prev = i > 0 ? run[i - 1] : "";
      const next = run[i + 2] || "";
      const s = candStats.get(bg) || { n: 0, subj: 0, obj: 0, hon: 0, red: 0, rel: 0, first: turn, last: turn };
      s.n++; s.last = turn;
      if (prev && OBJ_PRE.includes(prev)) s.obj++;
      if (prev && ADV_HEAD.includes(prev)) s.adv = (s.adv || 0) + 1;
      if (next && SUBJ_NEXT.includes(next)) s.subj++;
      if (bg[0] === bg[1]) s.red++;
      if (HON.includes(bg[1])) s.hon++;
      candStats.set(bg, s);
    }
  }
}
const RE_CHAR = /([\u4e00-\u9fa5A-Za-z0-9]{2,6})\s*(?:是|就是)\s*《([^》]{2,20})》\s*(?:里|中)?\s*(?:的)?\s*(?:角色|人物|主角)/g;
const RE_PET = /我(?:家|们家|的|那只|养的)?\s*(猫|狗|宠物)\s*(?:名字)?叫\s*([\u4e00-\u9fa5A-Za-z]{1,4})/g;
const RE_KIN = /([\u4e00-\u9fa5]{2,3})\s*(?:是|就是我|是我)\s*(?:我的)?\s*(妈|爸爸|爸|姐姐|姐|弟弟|弟|妹妹|妹|哥哥|哥|对象|女朋友|男朋友|室友|同事|朋友|医生|大夫)/g;
const RE_CALL = /我(?:的)?\s*(妈|爸爸|爸|姐姐|姐|弟弟|弟|妹妹|妹|哥哥|哥|对象|女朋友|男朋友|室友|同事|朋友|医生|猫|狗|宠物)\s*叫\s*([\u4e00-\u9fa5]{2,4})/g;
const RE_WORK = [/《([^》]{2,20})》/g, /([\u4e00-\u9fa5A-Za-z0-9]{2,12})\s*(?:这|那)(?:游戏|番|剧|片子|电影)/g];
function learnRelations(rec) {
  const u = String(rec.user || "");
  for (const m of u.matchAll(RE_CHAR)) { if (m[1] && m[2]) { addRel(m[1], "出处", m[2], rec); workSet.add(m[2]); bumpCand(m[1], rec.turn, "rel"); } }
  for (const m of u.matchAll(RE_PET)) { if (m[2]) { addRel(m[2], "身份", "我的" + m[1], rec); petSet.add(m[2]); bumpCand(m[2], rec.turn, "rel"); } }
  for (const m of u.matchAll(RE_KIN)) { if (m[1] && m[2]) { addRel(m[1], "关系", "我的" + m[2], rec); bumpCand(m[1], rec.turn, "rel"); } }
  for (const m of u.matchAll(RE_CALL)) { if (m[1] && m[2]) { addRel(m[2], m[1] === "猫" || m[1] === "狗" || m[1] === "宠物" ? "身份" : "关系", "我的" + m[1], rec); bumpCand(m[2], rec.turn, "rel"); if (m[1] === "猫" || m[1] === "狗" || m[1] === "宠物") petSet.add(m[2]); } }
  for (const re of RE_WORK) for (const m of u.matchAll(re)) { if (m[1]) workSet.add(m[1]); }
}
const knownNames = new Map();
const ADV_HEAD = "很太真挺够特最更没不别总老是就都也还";
function finalizeNames() {
  knownNames.clear();
  for (const [name, s] of candStats) {
    let ok = false;
    if (s.rel > 0) ok = true;
    else if (s.hon >= 2 && s.n >= 2) ok = true;
    else if ((name[0] === "老" || name[0] === "小") && s.n >= 8) ok = true;
    else if (s.n >= 8 && s.obj >= V16_NAME_OBJ && s.subj >= 2 && !s.adv) ok = true;
    if (ok) knownNames.set(name, "ent");
  }
  for (const [name] of candStats) if (RELFACTS.some((f) => f.sub === name)) knownNames.set(name, "ent");
  for (const w of workSet) if (!knownNames.has(w) && w.length >= 2) knownNames.set(w, "work");
}
let entIndex = null;
let idxBuiltLen = -1;
function buildEntityIndex() {
  finalizeNames();
  entIndex = new Map();
  const names = [...knownNames.keys()].filter((n) => knownNames.get(n) === "ent");
  const petHits = new Map();
  let focusPerson = "";
  let focusPet = "";
  for (const t of turns) {
    const txt = String(t.user || "") + " " + String(t.assistant || "");
    const hit = [];
    for (const n of names) if (n.length >= 2 && txt.includes(n)) hit.push(n);
    let weak = "";
    if (!hit.length && PRON.test(txt)) {
      const cand = PRON_IT.test(txt) ? (focusPet || focusPerson) : (/她|他/.test(txt) ? focusPerson : focusPerson);
      if (cand) weak = cand;
    }
    const put = (n, w) => {
      if (!n) return;
      let m2 = entIndex.get(n);
      if (!m2) { m2 = new Map(); entIndex.set(n, m2); }
      m2.set(t.turn, Math.max(m2.get(t.turn) || 0, w));
    };
    for (const n of hit) put(n, 2);
    if (weak) put(weak, V16_PRON_W);
    if (hit.length && /猫|狗|宠物/.test(txt)) for (const n of hit) petHits.set(n, (petHits.get(n) || 0) + 1);
    if (hit.length) {
      const last = hit[hit.length - 1];
      if (petSet.has(last)) focusPet = last; else focusPerson = last;
    }
  }
  for (const [n, c] of petHits) if (c >= 2) petSet.add(n);
  idxBuiltLen = turns.length;
}
function ensureIndex() { if (!entIndex || idxBuiltLen !== turns.length) buildEntityIndex(); }
function nameIn(str, name) { return String(str || "").includes(name); }
const ATTR_Q = [
  { re: /多重|几斤|体重|多少斤|称|胖|瘦|承重/, h: /斤|公斤|体重|称|胖|瘦/ },
  { re: /钱|借|欠|还|垫|催|块|元|工资|账单|对账/, h: /块|元|毛|借|欠|还|垫|转|工资|红包|水电/ },
  { re: /什么时候|哪天|几号|多久|多久了|日期|几月/, h: /月|日|号|周|星期|明天|后天|月底|月初/ },
  { re: /关系|谁|是谁|对象|妈|爸|姐|妹|哥|弟|同事|室友/, h: /是我|对象|男朋友|女朋友|妈|爸|姐|妹|哥|弟|室友|同事|朋友/ },
  { re: /猫|狗|宠物|喂|粮|砂|绝育|疫苗/, h: /猫|狗|宠物|粮|砂|绝育|疫苗|饮水机|猫包/ },
];
function resolveQuestionEntities(q) {
  ensureIndex();
  const names = [...knownNames.keys()];
  const ents = [];
  const works = [];
  for (const n of names) {
    if (n.length < 2) continue;
    if (!q.includes(n)) continue;
    if (knownNames.get(n) === "work") works.push(n);
    else if (!ents.includes(n)) ents.push(n);
  }
  if (!ents.length && !works.length && PRON.test(q) && entIndex) {
    const wantPet = PRON_IT.test(q);
    let bestN = null;
    let bestT = -1;
    for (const [n, m2] of entIndex) {
      if (petSet.size) {
        if (wantPet && !petSet.has(n)) continue;
        if (!wantPet && petSet.has(n)) continue;
      }
      for (const [tn] of m2) if (tn > bestT) { bestT = tn; bestN = n; }
    }
    if (bestN && (!V16_PRON_FAR || !cutoff || bestT >= cutoff - V16_PRON_FAR)) ents.push(bestN);
  }
  return { ents: ents.slice(0, 2), works: works.slice(0, 2) };
}
function relLinesFor(name) {
  const out = [];
  for (const f of RELFACTS) {
    if (f.sub !== name && f.state !== name) continue;
    out.push(f.sub === name ? name + " " + f.attr + "：" + f.state : f.sub + " 与 " + name + " 相关（" + f.attr + "）");
  }
  return out.slice(0, 2);
}
const FUNC_CH = "你我他她它的是了在有吧呢吗啊怎什么这那个还就都也把被给对从到说要想看觉得然后所以因为但是而且";
function contentBigrams(q) {
  const out = [];
  for (const run of String(q || "").match(/[一-龥]{2,}/g) || []) {
    for (let i = 0; i + 1 < run.length; i++) {
      const bg = run.slice(i, i + 2);
      if (out.includes(bg)) continue;
      if ([...bg].some((c) => FUNC_CH.includes(c))) continue;
      out.push(bg);
    }
  }
  return out.slice(0, 8);
}
function entityBlock(q, cutoff, room) {
  const hit = resolveQuestionEntities(q);
  const all = hit.ents.concat(hit.works);
  if (!all.length || !entIndex) return { chunks: [], len: 0, names: [], turns: [] };
  const qbg = contentBigrams(q);
  const wantNum = ATTR_Q.some((a) => a.re.test(q));
  const cap = Math.max(0, Math.min(V16_ENT_CAP, room - 40));
  const chunks = [];
  const usedTurns = [];
  let len = 0;
  for (const name of all.slice(0, 2)) {
    const rows = [];
    const m2 = entIndex.get(name);
    if (m2) {
      for (const [tn, w] of m2) {
        if (cutoff && tn > cutoff) continue;
        const t = turns[tn - 1] && turns[tn - 1].turn === tn ? turns[tn - 1] : null;
        if (!t) continue;
        const txt = String(t.user || "") + " " + String(t.assistant || "");
        let sc = w * 2;
        let qh = 0;
        for (const g of qbg) if (txt.includes(g)) { sc += 2; qh++; }
        let ah = 0;
        for (const a of ATTR_Q) if (a.re.test(q) && a.h.test(txt)) { sc += 4; ah++; }
        const hasNum = /[0-9０-９]|[一二两三四五六七八九十百]+\s*(斤|块|元|号|月|日|岁|次)/.test(txt);
        if (hasNum) sc += 1;
        if (wantNum && !hasNum && !ah) sc -= 3;
        if (V16_RECB && cutoff) sc += Math.max(0, 3 - Math.floor((cutoff - tn) / 40));
        rows.push({ tn: tn, sc: sc, t: t, kind: w, ev: qh + ah });
      }
    }
    if (!rows.length) continue;
    rows.sort((a, b) => (b.sc - a.sc) || (b.tn - a.tn));
    const keep = rows.filter((r) => r.sc >= (wantNum ? 6 : 4)).slice(0, V16_ENT_TOP);
    if (!keep.length) continue;
    const head = "【实体：" + name + "】";
    if (len + head.length + 1 > cap) break;
    chunks.push(head);
    len += head.length + 1;
    for (const L of relLinesFor(name)) {
      const line = "· " + L;
      if (len + line.length + 1 > cap) break;
      chunks.push(line); len += line.length + 1;
    }
    for (const r of keep) {
      const line = "・第" + r.tn + "轮 " + String(iso2date(r.t.time) || "").slice(5) + " 用户：" + clip(r.t.user, 100) + " 助手：" + clip(r.t.assistant, 110);
      if (len + line.length + 1 > cap) break;
      if (usedTurns.filter((x) => x.tn === r.tn).length) continue;
      chunks.push(line); usedTurns.push({ tn: r.tn });
      len += line.length + 1;
      if (chunks.length > 8) break;
    }
  }
  return { chunks: chunks, len: len, names: all, turns: usedTurns.map((x) => x.tn) };
}
const reply = (o) => process.stdout.write(JSON.stringify(o) + "\n");
const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const STOP = /^(什么|怎么|是不是|今天|昨天|现在|那个|这个|一下|可以|还是|真的|好像|我们|你们|他们|就是|没有|知道|觉得|不是|但是|所以|因为|如果|时候)/;
const CJK = /[\u4e00-\u9fa5]{2,4}/g;
const DUE_VERB_BASE = /(约|生日|考试|考|体检|复查|截止|截止日|取|交|交费|送|缴费|预存|面试|试用|开会|装修|搬|聚会|局|吃饭|见面|还钱|欠|答应|说好|约好|提醒|记着|别忘了|报销|还款|交付|付|到期|答复|回她|最后期限|期限)/;
const DUE_VERB = process.env.V16_DUE2 === "1" ? new RegExp(DUE_VERB_BASE.source.slice(0, -1) + "|快递|驿站|到货|下单|送到|装上|送来|取件|到站)") : DUE_VERB_BASE;
const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToNum(s) {
  if (!s) return NaN;
  if (/^\d+$/.test(s)) return Number(s);
  let n = 0; let tmp = 0;
  for (const ch of s) {
    if (ch === "十") { tmp = tmp === 0 ? 1 : tmp; n += tmp * 10; tmp = 0; }
    else if (CN_NUM[ch] != null) tmp = CN_NUM[ch];
    else return NaN;
  }
  return n + tmp;
}
function contentWords(q) {
  const out = [];
  for (const m of String(q).matchAll(CJK)) { const w = m[0]; if (!STOP.test(w) && !out.includes(w)) out.push(w); }
  return out.slice(0, 5);
}
function resolveDateInSentence(s, ts, turnDate) {
  const future = (d) => d && d > turnDate;
  try {
    const arr = when.resolveAll ? when.resolveAll(s, ts.getTime(), calendar) : null;
    if (Array.isArray(arr)) {
      for (const x of arr) { if (x && x.date && x.kind !== "clock" && future(x.date)) return { date: x.date, label: x.label || x.kind || "" }; }
    }
  } catch {}
  const y = ts.getFullYear(); const mo = ts.getMonth(); const pad2 = (n) => String(n).padStart(2, "0");
  const day = (v) => (Number.isFinite(v) ? y + "-" + pad2(mo + 1) + "-" + pad2(v) : null);
  const take = (d, label) => (future(d) ? { date: d, label } : null);
  let m;
  if ((m = s.match(/(?:这个月|本月|这月)([\d一二两三四五六七八九十]{1,3})[日号]/))) { const r = take(day(cnToNum(m[1])), "本月" + m[1] + "号"); if (r) return r; }
  if ((m = s.match(/下个?月([\d一二两三四五六七八九十]{1,3})[日号]/))) { const v = cnToNum(m[1]); if (Number.isFinite(v)) { const r = take(ymd(new Date(y, mo + 1, v)), "下月" + m[1] + "号"); if (r) return r; } }
  if ((m = s.match(/(\d{1,2})月(\d{1,2})[日号]/))) { const r = take(y + "-" + pad2(Number(m[1])) + "-" + pad2(Number(m[2])), m[1] + "月" + m[2] + "日"); if (r) return r; }
  if ((m = s.match(/(?:春节|除夕|元宵|清明|端午|中秋|元旦|腊八)(?:节)?前([\d一二两三四五六七八九十]{1,3})天/))) {
    const name = m[0].replace(/(?:节)?前[\d一二两三四五六七八九十]{1,3}天/, "");
    const back = cnToNum(m[1]);
    try { const w = when.resolveWhen(name, ts.getTime(), calendar); if (w && w.date && Number.isFinite(back)) { const d = new Date(w.date + "T12:00:00"); d.setDate(d.getDate() - back); const r = take(ymd(d), name + "前" + m[1] + "天"); if (r) return r; } } catch {}
  }
  const monthEnd = new Date(y, mo + 1, 0);
  if (s.includes("月底")) { const r = take(ymd(monthEnd), "月底"); if (r) return r; }
  if ((m = s.match(/([\d一二两三四五六七八九十]{1,3})[日号]/))) { const r = take(day(cnToNum(m[1])), m[1] + "号"); if (r) return r; }
  return null;
}
function extractDue(turn) {
  const ts = new Date(turn.time);
  if (!Number.isFinite(ts.getTime())) return [];
  const turnDate = ymd(ts);
  const text = (turn.user || "") + "\n" + (turn.assistant || "");
  const out = [];
  for (const sent of text.split(/[。！？\n]/)) {
    const s = sent.trim();
    if (!s || !DUE_VERB.test(s)) continue;
    const r = resolveDateInSentence(s, ts, turnDate);
    if (!r || !r.date) continue;
    if (r.date <= turnDate) continue;
    out.push({ date: r.date, label: r.label || "", turn: turn.turn, text: clip(s, 150) });
    if (out.length >= 3) break;
  }
  return out;
}
function dueLines(nowISO, { maxPastDays = 7 } = {}) {
  const now = new Date(nowISO);
  if (!Number.isFinite(now.getTime())) return [];
  const today = ymd(now);
  const todayRows = [];
  const pastRows = [];
  for (const r of dueRows) {
    if (!r || !r.date) continue;
    if (r.date > today) continue;
    const dd = new Date(r.date + "T00:00:00");
    const diff = Math.round((new Date(today + "T00:00:00") - dd) / 86400000);
    if (diff > maxPastDays) continue;
    const line = "第" + r.turn + "轮（" + r.date + (r.label ? " " + r.label : "") + "）：" + r.text;
    if (r.date === today) todayRows.push(line); else pastRows.push({ diff, line });
  }
  pastRows.sort((a, b) => a.diff - b.diff);
  return [...todayRows.slice(-4), ...pastRows.slice(0, 2).map((x) => x.line)];
}
function subjectTurns(q) {
  const cands = contentWords(q);
  const score = new Map();
  for (const t of turns) { const s = (t.user || "") + (t.assistant || ""); for (const w of cands) if (s.includes(w)) score.set(w, (score.get(w) || 0) + 1); }
  const hot = [...score.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => w);
  const out = [];
  for (const w of hot) {
    const hits = turns.filter((t) => (t.user || "").includes(w) || (t.assistant || "").includes(w));
    for (const t of hits.slice(-2).reverse()) out.push({ turn: t.turn, text: "〔" + w + "〕第" + t.turn + "轮 用户：" + clip(t.user, 90) + " 助手：" + clip(t.assistant, 120) });
  }
  return out;
}
function recentSix(n) {
  return turns.slice(-(n || 6)).map((t) => ({ turn: t.turn, text: "第" + t.turn + "轮 用户：" + clip(t.user, 110) + " 助手：" + clip(t.assistant, 140) }));
}
function parseHits(q, limit) {
  const raw = String(searchMemory(q, "all", limit) || "");
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || /^【|^\d+\.\s/.test(line)) continue;
    const m = line.match(/bench\.jsonl:(\d+)\s+(.*)$/);
    if (!m) continue;
    const t = turns[Number(m[1]) - 1];
    if (t) out.push(t);
  }
  return out;
}
// 2026-11-26 v9：按「属性」定向取——问句里的属性词映射到历史里的同义说法，
// 只取真正提到该属性的轮次，不加窗口、不提预算（v8 放宽召回反而掉分的教训）。
const ATTR_SYN = [
  { name: "体重", q: /多重|体重|几斤|多少斤|胖了|瘦了/, h: /斤|公斤|体重|胖|瘦/ },
  { name: "生日", q: /生日|几号生|过生/, h: /生日|出生|几号|属相/ },
  { name: "工作", q: /工作|上班|职业|干什么的|在哪干/, h: /上班|工作|单位|公司|窗口|值班|班次/ },
  { name: "饮食", q: /吃|喝|忌口|不吃|过敏/, h: /不吃|过敏|忌口|爱吃|喜欢|讨厌/ },
  { name: "宠物", q: /猫|狗|宠物|汤团|养了/, h: /猫|狗|宠物|粮|砂|绝育|疫苗/ },
  { name: "关系", q: /对象|男朋友|女朋友|妈|爸|姐|妹|哥|弟|同事|室友/, h: /对象|男朋友|女朋友|我妈|我爸|我姐|我妹|我哥|我弟|同事|室友/ },
  { name: "住处", q: /住哪|家在哪|搬家|房子/, h: /住|家|搬|租房|小区|楼/ },
  { name: "钱", q: /欠|借|钱|还|工资|花/, h: /欠|借|还|工资|块|元|转/ },
];
function attrTurns(q, limit = 3) {
  const out = [];
  const seen = new Set();
  for (const a of ATTR_SYN) {
    if (!a.q.test(q)) continue;
    for (const t of parseHits(a.name, 6)) {
      if (seen.has(t.turn)) continue;
      if (!a.h.test((t.user || "") + (t.assistant || ""))) continue;
      seen.add(t.turn);
      out.push({ turn: t.turn, text: "〔" + a.name + "〕第" + t.turn + "轮 用户：" + clip(t.user, 100) + " 助手：" + clip(t.assistant, 120) });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function keywordTurns(q) {
  const seen = new Set();
  const out = [];
  const push = (t) => { if (t && !seen.has(t.turn)) { seen.add(t.turn); out.push(t); } };
  for (const t of parseHits(q, 8)) push(t);
  for (const w of contentWords(q).slice(0, 3)) for (const t of parseHits(w, 5)) push(t);
  return out.slice(0, 12);
}
// ===== v6: 时间锚（规则解析 -> 按逻辑时间过滤 -> 邻轮扩展）=====
const WEEKDAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
const CN_DIGIT = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnNum(s) {
  if (s == null) return NaN;
  const t = String(s).trim();
  if (!t) return NaN;
  if (/^[0-9]+$/.test(t)) return Number(t);
  if (t === "十") return 10;
  const m = t.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? CN_DIGIT[m[1]] : 1) * 10 + (m[2] ? CN_DIGIT[m[2]] : 0);
  if (t.length === 1 && CN_DIGIT[t]) return CN_DIGIT[t];
  return NaN;
}
function iso2date(v) { const m = String(v || "").match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})/); return m ? m[1] + "-" + m[2] + "-" + m[3] : ""; }
function isoHour(v) { const m = String(v || "").match(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T([0-9]{2})/); return m ? Number(m[1]) : NaN; }
function dnum(d) { const m = String(d || "").match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN; }
function num2date(n) { const x = new Date(n); return x.getUTCFullYear() + "-" + pad(x.getUTCMonth() + 1) + "-" + pad(x.getUTCDate()); }
function dadd(d, n) { const t = dnum(d); return Number.isFinite(t) ? num2date(t + n * 86400000) : ""; }
function wdOf(d) { const t = dnum(d); if (!Number.isFinite(t)) return 0; const g = new Date(t).getUTCDay(); return g === 0 ? 7 : g; }
function monEnd(d) { const y = Number(d.slice(0, 4)); const mo = Number(d.slice(5, 7)); return num2date(Date.UTC(y, mo, 0)); }
function monStart(d) { return d.slice(0, 7) + "-01"; }
function prevMon(d) { const y = Number(d.slice(0, 4)); const mo = Number(d.slice(5, 7)); return mo === 1 ? (y - 1) + "-12" : y + "-" + pad(mo - 1); }
function parseTimeAnchors(q, nowISO) {
  const base = iso2date(nowISO);
  if (!base) return { anchors: [], future: [], base: "" };
  const baseN = dnum(base);
  let S = String(q || "");
  const raw = [];
  const future = [];
  const eat = (m) => { S = S.slice(0, m.index) + "□".repeat(m[0].length) + S.slice(m.index + m[0].length); };
  const add = (start, end, label, extra) => { raw.push(Object.assign({ start: start, end: end || start, label: label, tol: 1 }, extra || {})); };
  const words = [
    ["大前天", -3, null, null], ["前天", -2, null, null],
    ["昨天晚上", -1, 17, 24], ["昨晚", -1, 17, 24],
    ["昨天", -1, null, null], ["昨日", -1, null, null],
    ["今天早上", 0, 0, 12], ["今早", 0, 0, 12],
    ["今天", 0, null, null], ["今日", 0, null, null], ["今儿", 0, null, null]
  ];
  for (const w of words) {
    const i = S.indexOf(w[0]);
    if (i < 0) continue;
    const d = dadd(base, w[1]);
    add(d, d, w[0], w[2] == null ? null : { h0: w[2], h1: w[3] });
    S = S.slice(0, i) + "□".repeat(w[0].length) + S.slice(i + w[0].length);
  }
  let m;
  if ((m = S.match(/(上|上个|上一|这|本|这个|下|下个)个?(?:周|星期|礼拜)([一二三四五六日天末])/))) {
    const qual = m[1];
    const ch = m[2];
    const ws = dadd(base, -(wdOf(base) - 1));
    const isPrev = qual === "上" || qual === "上个" || qual === "上一";
    const isNext = qual === "下" || qual === "下个";
    const isThis = qual === "这" || qual === "本" || qual === "这个";
    let s0 = "";
    let s1 = "";
    if (ch === "末") { s0 = dadd(ws, isPrev ? -2 : 5); s1 = dadd(s0, 1); }
    else { s0 = dadd(ws, (isPrev ? -7 : isNext ? 7 : 0) + WEEKDAY[ch] - 1); s1 = s0; }
    if (isNext) future.push(m[0]);
    else if (dnum(s0) > baseN) { if (isThis) future.push(m[0]); else { add(dadd(s0, -7), dadd(s1, -7), m[0]); } }
    else add(s0, s1, m[0]);
    eat(m);
  }
  if ((m = S.match(/(?:周|星期|礼拜)([一二三四五六日天末])/))) {
    const ws = dadd(base, -(wdOf(base) - 1));
    if (m[1] === "末") {
      let sat = dadd(ws, 5);
      if (dnum(sat) > baseN) sat = dadd(sat, -7);
      add(sat, dadd(sat, 1), m[0]);
    } else {
      let d = dadd(ws, WEEKDAY[m[1]] - 1);
      if (dnum(d) > baseN) d = dadd(d, -7);
      add(d, d, m[0]);
    }
    eat(m);
  }
  if ((m = S.match(/(上|上个|上一|这|本|这个|下|下个)个?(?:周|星期|礼拜)/))) {
    const ws = dadd(base, -(wdOf(base) - 1));
    const q0 = m[1];
    if (q0 === "下" || q0 === "下个") future.push(m[0]);
    else if (q0 === "上" || q0 === "上个" || q0 === "上一") add(dadd(ws, -7), dadd(ws, -1), m[0]);
    else add(ws, base, m[0]);
    eat(m);
  }
  if ((m = S.match(/([0-9一二两三四五六七八九十]{1,2})[ ]*天(?:前|以前)/))) {
    const n = cnNum(m[1]);
    if (n > 0) { const d = dadd(base, -n); add(d, d, m[0]); eat(m); }
  }
  if ((m = S.match(/前几天|前一阵/))) { add(dadd(base, -6), dadd(base, -2), m[0]); eat(m); }
  if ((m = S.match(/([0-9一二两三四五六七八九十]{1,2})[ ]*月[ ]*([0-9一二两三四五六七八九十]{1,3})[ ]*[日号]/))) {
    const mo = cnNum(m[1]); const da = cnNum(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const y = Number(base.slice(0, 4));
      let d = num2date(Date.UTC(y, mo - 1, da));
      if (dnum(d) > baseN) d = num2date(Date.UTC(y - 1, mo - 1, da));
      add(d, d, m[0]); eat(m);
    }
  }
  if ((m = S.match(/(^|[^第0-9])([0-9]{1,2}|[一二两三四五六七八九十]{1,3})[ ]*([号日])/))) {
    const pre = m[1] || "";
    const val = cnNum(m[2]);
    const suf = m[3];
    const after = S.slice(m.index + m[0].length, m.index + m[0].length + 2);
    const badAfter = /^(窗口|楼|门|桌|台|厅|床|柜|车|线|机|位|房|院|区|岗|单|口|通道|车厢|街|路|店|摊|株|种)/;
    const badPre = /[生周节假今昨明当次每整星礼]/;
    let ok = Number.isFinite(val) && val >= 1 && val <= 31;
    if (ok && suf === "号" && badAfter.test(after)) ok = false;
    if (ok && suf === "日" && badPre.test(pre)) ok = false;
    if (ok) {
      const y = Number(base.slice(0, 4));
      const mo = Number(base.slice(5, 7));
      let d = num2date(Date.UTC(y, mo - 1, val));
      if (dnum(d) > baseN) d = num2date(Date.UTC(y, mo - 2, val));
      add(d, d, m[0]); eat(m);
    }
  }
  if (/月底|月末/.test(S)) { const d = monEnd(base); if (dnum(d) > baseN) add(monStart(base), base, "月底"); else add(d, d, "月底"); S = S.replace(/月底|月末/, "□□"); }
  if (/月初/.test(S)) { let d = monStart(base); if (dnum(d) > baseN) d = monStart(prevMon(base)); add(d, d, "月初"); S = S.replace("月初", "□□"); }
  if ((m = S.match(/(上|上个|上一)个?月/))) { const pm = prevMon(base); add(monStart(pm), monEnd(pm), m[0]); eat(m); }
  else if ((m = S.match(/(这个|本|这)个?月/))) { add(monStart(base), base, m[0]); eat(m); }
  if ((m = S.match(/刚才|刚刚|刚还/))) { add(base, base, m[0], { tol: 0 }); eat(m); }
  if ((m = S.match(/那天|那次|那回|那时候|当时|上回|上次|上上一次/))) { raw.push({ kind: "deictic", label: m[0], start: "", end: "", tol: 0 }); eat(m); }
  const anchors = [];
  for (const a of raw) {
    if (a.kind === "deictic") { anchors.push(a); continue; }
    if (!a.start) continue;
    const lo = dadd(a.start, -(a.tol || 0));
    const hi = dadd(a.end, a.tol || 0);
    if (!lo || !hi) continue;
    if (dnum(lo) > baseN) { future.push(a.label); continue; }
    anchors.push(Object.assign(a, { lo: lo, hi: hi }));
  }
  return { anchors: anchors.slice(0, 4), future: future, base: base };
}
const DEICTIC_MIN = Number(process.env.SIDE_V6_DEICTIC_MIN || 3);
const V6_DEICTIC = process.env.SIDE_V6_DEICTIC !== "0";
const V6_TIME_CAP = Number(process.env.SIDE_V6_TIME_CAP || 360);
const V6_ANCHORS = Number(process.env.SIDE_V6_ANCHORS || 1);
const V6_NEIGHBORS = Number(process.env.SIDE_V6_NEIGHBORS || 1);
function deicticWords(q) {
  const out = [];
  const runs = String(q || "").match(/[一-龥]+/g) || [];
  for (const run of runs) {
    for (let i = 0; i + 1 < run.length; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOP.test(bg) && !out.includes(bg)) out.push(bg);
    }
  }
  return out.slice(0, 8);
}
function resolveDeictic(q, cutoff, exclude) {
  const kw = deicticWords(q);
  if (kw.length < DEICTIC_MIN) return null;
  const cut = Number(cutoff) || 0;
  let bestN = 0;
  let bestT = null;
  for (const t of turns) {
    if (cut && t.turn > cut) continue;
    if (exclude && exclude.has(t.turn)) continue;
    const txt = (t.user || "") + " " + (t.assistant || "");
    let n = 0;
    for (const w of kw) if (txt.includes(w)) n++;
    if (n < DEICTIC_MIN) continue;
    if (n > bestN || (n === bestN && bestT && t.turn > bestT.turn)) { bestN = n; bestT = t; }
  }
  if (!bestT) return null;
  const d = iso2date(bestT.time);
  if (!d) return null;
  return { start: d, end: d, lo: d, hi: d, label: "那次-" + d.slice(5), tol: 0, kind: "deictic", n: bestN };
}
function timeHits(anchors, q, cutoff, exclude) {
  const kw = deicticWords(q);
  const cut = Number(cutoff) || 0;
  const eff = [];
  for (const a of anchors) {
    if (a.kind === "deictic") { if (!V6_DEICTIC) continue; const r = resolveDeictic(q, cut, exclude); if (r) eff.push(r); continue; }
    eff.push(a);
  }
  const pool = new Map();
  for (const a of eff) {
    for (const t of turns) {
      if (cut && t.turn > cut) continue;
      if (exclude && exclude.has(t.turn)) continue;
      const d = iso2date(t.time);
      if (!d || d < a.lo || d > a.hi) continue;
      if (a.h0 != null) { const h = isoHour(t.time); if (!(h >= a.h0 && h < a.h1)) continue; }
      const txt = (t.user || "") + " " + (t.assistant || "");
      let n = 0;
      for (const w of kw) if (txt.includes(w)) n++;
      if (kw.length && n === 0) continue;
      const sc = 1 + n * 2;
      const cur = pool.get(t.turn);
      if (!cur || cur.sc < sc) pool.set(t.turn, { turn: t.turn, sc: sc, t: t, label: a.label });
    }
  }
  const hits = [...pool.values()].sort((x, y) => (y.sc - x.sc) || (y.turn - x.turn));
  return { hits: hits, eff: eff };
}
function timeSection(anchors, q, cutoff, budget, exclude) {
  const r = timeHits(anchors, q, cutoff, exclude);
  if (!r.hits.length) return { header: "", lines: [], labels: r.eff.map((a) => a.label) };
  const labels = [];
  for (const a of r.eff) {
    const s = a.label + " " + a.start.slice(5);
    if (!labels.includes(s)) labels.push(s);
  }
  const header = "【时间锚：" + labels.join(" / ") + "】";
  let usedLen = header.length + 1;
  const byTurn = new Map();
  for (const t of turns) byTurn.set(t.turn, t);
  const picked = new Map();
  const cut = Number(cutoff) || 0;
  const put = (t, kind) => {
    if (!t) return;
    if (cut && t.turn > cut) return;
    if (exclude && exclude.has(t.turn)) return;
    const cur = picked.get(t.turn);
    if (!cur || (cur.kind !== "anchor" && kind === "anchor")) picked.set(t.turn, { t: t, kind: kind });
  };
  for (const h of r.hits.slice(0, V6_ANCHORS)) {
    put(h.t, "anchor");
    if (V6_NEIGHBORS >= 1) {
      put(byTurn.get(h.turn - 1), "neighbor");
      put(byTurn.get(h.turn + 1), "neighbor");
    }
  }
  const order = [...picked.values()].sort((a, b) => ((a.kind === "anchor" ? 0 : 1) - (b.kind === "anchor" ? 0 : 1)) || (a.t.turn - b.t.turn));
  const sel = [];
  for (const row of order) {
    const text = "第" + row.t.turn + "轮 · " + String(iso2date(row.t.time)).slice(5) + " · 用户：" + clip(row.t.user, 100) + " 助手：" + clip(row.t.assistant, 120);
    if (usedLen + text.length + 1 > budget) continue;
    sel.push({ turn: row.t.turn, text: text, kind: row.kind });
    usedLen += text.length + 1;
  }
  sel.sort((a, b) => a.turn - b.turn);
  return { header: header, lines: sel, labels: labels };
}
// v16：稀有词（idf）轮次检索——问句里少见但确实出现过的词，比整句检索更抗「多词交集落空」
function idfTokenTurns(q, cutoff, limit) {
  const N = Math.max(1, turns.length);
  const toks = [];
  for (const run of String(q || "").match(/[\u4e00-\u9fa5]{2,}/g) || []) {
    for (let n = 3; n >= 2; n--) {
      for (let i = 0; i + n <= run.length; i++) {
        const t = run.slice(i, i + n);
        if (toks.includes(t)) continue;
        if ([...t].some((c) => FUNC_CH.includes(c))) continue;
        if (COMMON.has(t)) continue;
        toks.push(t);
      }
    }
  }
  const pick = [];
  for (const t of toks) {
    let c = 0;
    for (const tr of turns) {
      if (cutoff && tr.turn > cutoff) continue;
      if ((tr.user || "").includes(t) || (tr.assistant || "").includes(t)) { c++; if (c > 80) break; }
    }
    if (!c || c > 80) continue;
    pick.push({ t: t, c: c, idf: Math.log(1 + N / c) * (t.length === 3 ? 1.3 : 1) });
  }
  if (!pick.length) return [];
  pick.sort((a, b) => b.idf - a.idf);
  const use = pick.slice(0, 4);
  const sc = [];
  for (const tr of turns) {
    if (cutoff && tr.turn > cutoff) continue;
    const txt = (tr.user || "") + " " + (tr.assistant || "");
    let s = 0;
    let m = 0;
    let rare = 9;
    for (const u of use) {
      if (!txt.includes(u.t)) continue;
      s += u.idf; m++;
      if (u.c < rare) rare = u.c;
    }
    if (!m) continue;
    if (m < 2 && rare > V16_IDF_RARE) continue;
    if (txt.length < 12) continue;
    sc.push({ turn: tr.turn, t: tr, sc: s + m });
  }
  sc.sort((a, b) => (b.sc - a.sc) || (b.turn - a.turn));
  const picked = sc.slice(0, limit);
  if (process.env.V16_NB === "1" && picked.length) {
    const want = new Set(picked.map((x) => x.turn));
    for (const x of picked) {
      const nb = turns[x.turn] && turns[x.turn].turn === x.turn + 1 ? turns[x.turn] : null;
      if (nb && !want.has(nb.turn) && (!cutoff || nb.turn <= cutoff)) { want.add(nb.turn); picked.push({ turn: nb.turn, t: nb, sc: -1 }); }
    }
  }
  return picked.map((x) => ({ turn: x.turn, text: "第" + x.turn + "轮 用户：" + clip(x.t.user, 100) + " 助手：" + clip(x.t.assistant, 130) }));
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let req; try { req = JSON.parse(line); } catch { return reply({ ok: false, error: "bad json" }); }
  try {
    if (req.op === "ingest") {
      const t = req.turn || {};
      const rec = { turn: Number(t.turn ?? turns.length), time: t.time, user: String(t.user || ""), assistant: String(t.assistant || "") };
      const row = { kind: "turn", ts: rec.time || new Date().toISOString(), session: "bench22", turn: rec.turn, user: rec.user, assistant: rec.assistant };
      fs.appendFileSync(diaryFile, JSON.stringify(row) + "\n");
      turns.push(rec);
      scanCands(rec.user, rec.turn);
      scanCands(rec.assistant, rec.turn);
      learnRelations(rec);
      for (const d of extractDue(rec)) { dueRows.push(d); fs.appendFileSync(dueFile, JSON.stringify(d) + "\n"); }
      return reply({ ok: true, turns: turns.length, due: dueRows.length });
    }
    if (req.op === "due") {
      const lines = dueLines(req.now);
      return reply({ ok: true, count: lines.length, lines });
    }
    if (req.op === "retrieve") {
      const q = req.question || "";
      const chunks = [];
      const used = new Set();
      let len = 0;
      const dueTurns = [];
      const due = dueLines(req.now);
      const dueHdr = process.env.V16_TODAY === "0" ? "【今天到期】" : "【今天到期（今天=" + iso2date(req.now) + "）】";
      const dueGate = process.env.V16_DUE_TODAY === "1" ? due.some((L2) => L2.includes("（" + iso2date(req.now) + " ")) : true;
      if (due.length && dueGate) {
        chunks.push(dueHdr);
        for (const L2 of due) { if (len + L2.length > 460) break; chunks.push(L2); len += L2.length + 1; const md = L2.match(/^第([0-9]+)轮/); if (md) dueTurns.push(Number(md[1])); }
      }
      const anchorsP = parseTimeAnchors(q, req.now);
      // 2026-11-26 v16：实体/代称/代词展开。问句命中实体（或只有代词时指向最近实体）→
      // 先放该实体的关系事实 + 最相关的旧轮（数字/属性命中加权），跨句信息靠这里接上
      const eb = process.env.V16_ENT === "0" ? { chunks: [], len: 0, names: [], turns: [] } : entityBlock(q, req.cutoff, V16_CAP - len);
      if (eb.chunks.length) {
        for (const c of eb.chunks) chunks.push(c);
        len += eb.len;
        for (const tn of eb.turns) used.add(tn);
      }
      const recent = recentSix(V16_RECENT_N);
      const recentTurns = new Set(recent.map((x) => x.turn));
      const tLines = [];
      let timeLabels = [];
      if (anchorsP.anchors.length) {
        const tbudget = Math.min(V6_TIME_CAP, V16_CAP - len - 540);
        if (tbudget > 0) {
          const tsec = timeSection(anchorsP.anchors, q, req.cutoff, tbudget, recentTurns);
          timeLabels = tsec.labels;
          if (tsec.lines.length) {
            chunks.push(tsec.header); len += tsec.header.length + 1;
            for (const it of tsec.lines) { chunks.push(it.text); used.add(it.turn); tLines.push(it); len += it.text.length + 1; }
          }
        }
      }
      let recentLen = 0;
      const recentCap = eb.chunks.length ? V16_REC_CAP : 520;
      if (V16_REC_FIRST) {
        const sel = [];
        for (let i = recent.length - 1; i >= 0; i--) {
          const it = recent[i];
          if (recentLen + it.text.length + 2 > recentCap) break;
          sel.push(it); recentLen += it.text.length + 2;
        }
        sel.reverse();
        for (const it of sel) { chunks.push(it.text); used.add(it.turn); len += it.text.length + 2; }
      } else {
        for (const it of recent) {
          if (recentLen + it.text.length + 2 > recentCap) break;
          chunks.push(it.text); used.add(it.turn); recentLen += it.text.length + 2; len += it.text.length + 2;
        }
      }
      const subLines = [];
      for (const it of subjectTurns(q)) {
        if (len + it.text.length + 2 > V16_CAP) break;
        subLines.push(it.text); used.add(it.turn); len += it.text.length + 2;
      }
      if (subLines.length) chunks.push("【相关的人/事】", ...subLines);
      // v9：先放按属性定向取到的轮次（量小、精度高）
      const aLines = [];
      for (const it of attrTurns(q, eb.chunks.length ? 2 : 3)) {
        if (len + it.text.length + 2 > V16_CAP) break;
        aLines.push(it.text); used.add(it.turn); len += it.text.length + 2;
      }
      if (aLines.length) chunks.push("【定向】", ...aLines);
      const kLines = [];
      for (const it of (process.env.V16_IDF === "0" ? [] : idfTokenTurns(q, req.cutoff, eb.chunks.length ? 2 : 3))) {
        if (used.has(it.turn)) continue;
        if (len + it.text.length + 2 > V16_CAP) break;
        kLines.push(it.text); used.add(it.turn); len += it.text.length + 2;
      }
      for (const t of keywordTurns(q)) {
        const line = "第" + t.turn + "轮 用户：" + clip(t.user, 100) + " 助手：" + clip(t.assistant, 130);
        if (used.has(t.turn)) continue;
        if (len + line.length + 2 > V16_CAP) break;
        kLines.push(line); used.add(t.turn); len += line.length + 2;
      }
      if (kLines.length) chunks.push("【检索命中】", ...kLines);
      if (!kLines.length && !subLines.length && !tLines.length && recent.length) {
        chunks.push("（只找到部分线索：" + clip(recent[recent.length - 1].text, 120) + "；其余没有记录）");
      }
      const prompt = chunks.join("\n").slice(0, V16_CAP);
      return reply({ ok: true, prompt, entities: eb.names, ent_turns: eb.turns, used_turns: [...new Set([...used, ...dueTurns])].sort((a, b) => a - b), chars: prompt.length, due_count: due.length, time_anchors: anchorsP.anchors.map((a) => a.label), future_anchors: anchorsP.future, time_labels: timeLabels, time_turns: tLines.map((x) => x.turn), anchor_ranges: anchorsP.anchors.map((a) => (a.start || "") + "~" + (a.end || "")), time_chars: tLines.reduce((n, x) => n + x.text.length + 1, 0) });
    }
    if (req.op === "mark") {
      const lines = fs.existsSync(diaryFile) ? fs.readFileSync(diaryFile, "utf8").split(/\r?\n/).filter(Boolean).length : 0;
      return reply({ ok: true, token: { file: diaryFile, lines, turns: turns.length, due: dueRows.length } });
    }
    if (req.op === "rewind") {
      const tok = req.token || {};
      if (tok.file && fs.existsSync(tok.file)) {
        const lines = fs.readFileSync(tok.file, "utf8").split(/\r?\n/).filter(Boolean);
        fs.writeFileSync(tok.file, lines.slice(0, tok.lines || 0).map((l) => l + "\n").join(""));
      }
      if (Number.isFinite(tok.turns)) turns.length = tok.turns;
      if (Number.isFinite(tok.due)) dueRows.length = tok.due;
      return reply({ ok: true, turns: turns.length });
    }
    if (req.op === "cand") {
      const want = req.name || "";
      if (want) {
        const s = candStats.get(want);
        return reply({ ok: true, name: want, stat: s || null, known: knownNames.has(want) });
      }
      const top = [...candStats.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, Number(req.n || 60));
      return reply({ ok: true, cands: top.map(([n, s]) => n + " n=" + s.n + " o=" + s.obj + " s=" + s.subj + " h=" + s.hon + " r=" + s.red + " rel=" + s.rel) });
    }
    if (req.op === "names") {
      ensureIndex();
      return reply({ ok: true, names: [...knownNames.entries()].map(([n, k]) => n + ":" + k), rel: RELFACTS.slice(0, 40), pets: [...petSet] });
    }
    if (req.op === "stats") return reply({ ok: true, turns: turns.length, due: dueRows.length, mem: MEM });
    if (req.op === "close") { reply({ ok: true }); process.exit(0); }
    return reply({ ok: false, error: "unknown op " + req.op });
  } catch (e) { return reply({ ok: false, error: e.message }); }
});