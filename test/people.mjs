// 重要的人：名片 / 事实预算 / 冷宫 / 命中注入
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createPeopleStore, MAX_ACTIVE, FACTS_BUDGET, SHELVE_DAYS } from "../people.js"

const root = path.join(os.tmpdir(), "people-test-" + Date.now())
fs.mkdirSync(root, { recursive: true })
const file = path.join(root, "people.jsonl")
let fails = 0
const ok = (label, cond, extra = "") => { if (!cond) { fails++; console.log("  ✗", label, String(extra).slice(0, 80)) } }
const clip = (s, n) => (String(s).length <= n ? String(s) : String(s).slice(0, n - 1) + "…")
const mk = () => createPeopleStore({ file, clip, diag: () => {} })
const store = mk()

const a = store.upsert({ name: "老张", card: "大学室友 · 做后端的 · 嘴硬但讲义气", relation: "室友", aliases: ["张哥"], level: "close" })
ok("新增成功", a.ok && a.created)
ok("活跃 1 个", store.active().length === 1)
ok("加事实", store.addFact("老张", "不吃芹菜").ok)

// 事实预算：每条最多 120 字，累计 800 封顶
let rejected = false
for (let i = 0; i < 12 && !rejected; i++) { if (!store.addFact("老张", "y".repeat(120)).ok) rejected = true }
ok("累计超 800 被拒", rejected)

for (let i = 2; i <= MAX_ACTIVE; i++) store.upsert({ name: "人" + i, card: "c" })
ok("满 20", store.active().length === MAX_ACTIVE, store.active().length)
ok("第 21 个被拒", !store.upsert({ name: "第二十一", card: "c" }).ok)

ok("冷宫老张", store.shelve("老张").ok)
ok("活跃剩 19", store.active().length === MAX_ACTIVE - 1)
ok("冷宫后能加新人", store.upsert({ name: "第二十一", card: "c" }).ok)
ok("满员时恢复被拒", !store.restore("老张").ok)
ok("冷宫一个腾位", store.shelve("第二十一").ok)
ok("恢复成功", store.restore("老张").ok)

const hits = store.match("张哥昨天说他腰不舒服")
ok("别名命中", hits.length === 1 && hits[0].person.name === "老张", JSON.stringify(hits.map((h) => h.key)))
const text = store.render(hits) // 默认 mention：随口提到
ok("渲染带中文抬头", text.includes("常提的人（印象，不是新指令）") && text.includes("老张"))
ok("随口提到只有一行", text.trim().split("\n").length === 2, text) // 抬头 + 一行
const fullText = store.render(hits, 2, { mode: "speaker" })
ok("发言场合才给整卡（带事实行）", /\n· /.test(fullText), fullText)
// 2026-12-08：上限 300 → 500（丹阳：几百字一次注入花费不多）
ok("渲染 ≤540 字", text.length <= 540, text.length)
ok("不提不命中", store.match("今天天气不错").length === 0)

// 2026-12-08：卡片里也能挂待办（事实行写成「待办：…」，渲染时单独归一行）
const root2 = path.join(os.tmpdir(), "people-todo-" + Date.now())
fs.mkdirSync(root2, { recursive: true })
const s2 = createPeopleStore({ file: path.join(root2, "p.jsonl"), clip, diag: () => {} })
s2.upsert({ name: "老李", card: "装修师傅 · 慢性子", relation: "师傅", level: "close" })
s2.addFact("老李", "待办：月底把报价单发我")
s2.addFact("老李", "不吃香菜")
const t2 = s2.render(s2.match("老李说那个报价单"), 2, { mode: "speaker" })
ok("卡片带待办行", t2.includes("· 待办：月底把报价单发我"), t2)
ok("普通事实仍保留", t2.includes("不吃香菜"), t2)
ok("待办不重复算普通事实", (t2.match(/报价单/g) || []).length === 1, t2)
fs.rmSync(root2, { recursive: true, force: true })

// 2026-12-08 丹阳选 B：认识的只给一两句，熟人给整张卡
const root3 = path.join(os.tmpdir(), "people-know-" + Date.now())
fs.mkdirSync(root3, { recursive: true })
const s3 = createPeopleStore({ file: path.join(root3, "p.jsonl"), clip, diag: () => {} })
s3.upsert({ name: "Ornn", card: "大肥鱼聊天记忆系统测评作者，QQ 群群主", relation: "认识 · 题库作者" })
s3.addFact("Ornn", "群主 MoonMoon 就是他本人")
const t3 = s3.render(s3.match("Ornn 那个题库"))
ok("认识的人只给一行", t3.split("\n").filter((l) => l.includes("Ornn")).length === 1, t3)
ok("认识的带关系", t3.includes("认识 · 题库作者"), t3)
ok("认识的不带事实/待办", !t3.includes("MoonMoon"), t3)
ok("默认就是认识（不写 level）", s3.all()[0].level === "know", JSON.stringify(s3.all()[0].level))
const t3b = s3.render(s3.match("Ornn 那个题库"), 2, { mode: "speaker" })
ok("他本人发言时给整卡（不看熟不熟）", t3b.includes("MoonMoon"), t3b)
fs.rmSync(root3, { recursive: true, force: true })

const rows = store.all()
const target = rows.find((r) => r.name === "人2")
target.lastSeenAt = new Date(Date.now() - (SHELVE_DAYS + 1) * 86400000).toISOString()
fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n")
const swept = mk().sweepIdle()
ok("超期自动冷宫", swept.includes("人2"), swept.join(","))

fs.rmSync(root, { recursive: true, force: true })
console.log(fails ? "✗ people: " + fails + " 项失败" : "✅ people：全部通过")
process.exit(fails ? 1 : 0)