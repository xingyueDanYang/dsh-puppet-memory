// review-date.js — 「记忆保质期」的读时推导（0.75.0 收口）
// 只读时推导，不改库：写入时带 reviewAfterDays 与 verifiedAt；到 verifiedAt + 天数就读作待复核。
// 没这两个字段的旧条目永远不过期（零迁移）。index.js 和 semantic-recall.js 共用这一份，
// 免得语义候选、顺手取回这些旁路各自漏掉到期过滤。

export function reviewDueInfoOf(entry, now = Date.now()) {
  const days = Number(entry?.reviewAfterDays);
  if (!Number.isFinite(days) || days <= 0) return null;
  const v = Date.parse(String(entry?.verifiedAt || ""));
  if (!Number.isFinite(v)) return null;
  const due = v + days * 86400000;
  if (!(now >= due)) return null;
  return { reason: "待复核", at: new Date(due).toISOString(), by: "", verifiedAt: new Date(v).toISOString(), reviewAfterDays: days };
}
