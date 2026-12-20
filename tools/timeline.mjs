#!/usr/bin/env node
// 标签条目 / 时间目录 v1 CLI（P1）——只操作 deep/timeline.jsonl，不替换现有记忆检索。
// 用法：node tools/timeline.mjs add|append|link|query|tags|validate [选项]
// 数据目录默认 ~/.dsh/memory；测试用 DSH_MEMORY_DIR 隔离。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';

const MEM = process.env.DSH_MEMORY_DIR || path.join(os.homedir(), '.dsh', 'memory');
const DEEP = path.join(MEM, 'deep');
const TIMELINE = path.join(DEEP, 'timeline.jsonl');
const TAGS = path.join(DEEP, 'timeline-tags.json');
const DIARY = path.join(MEM, 'behavior', 'diary');
const CANON = ['工作', '学习', '日常', '知识', '技术', '引用', 'DSH'];
const ALIASES = { 生活: ['日常'], 外部资料: ['引用'], 知识技术: ['知识', '技术'], '知识/技术': ['知识', '技术'] };
const CT = { 日常: ['打招呼', '吃饭', '睡觉', '其他'], 工作: ['做计划', '正在干', '事后复盘', '其他'], 学习: ['进行时', '考试时', '其他'], 知识技术: ['知识', '技术', '综合', '其他'], 其他: [], 未分类: [] };
const AUTH = ['官方', '圈子', '其他', '未知'];
const BY = ['user', 'assistant', 'url', 'other'];
const TOP = new Set(['schemaVersion', 'id', 'tsFrom', 'tsTo', 'rounds', 'treeRefs', 'source', 'content', 'labels', 'purpose', 'review', 'status', 'title', 'keywords', 'hash', 'createdAt', 'updatedAt', 'mergedFrom']);
const DEFAULT_DESC = { 工作: '具体项目、事务、计划、执行或复盘', 学习: '持续学习、练习、备考或考核', 日常: '生活与日常交流（生活是查询别名）', 知识: '可迁移的概念、原理、经验性知识', 技术: '实现、架构、配置、排错、工具机制', 引用: '价值依赖外部资料、网址、图片或被引对象（外部资料是查询别名）', DSH: '内容以 DSH 为讨论对象' };
const fail = (m) => { throw new Error(m); };
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isTs = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const splitList = (arr) => (Array.isArray(arr) ? arr : []).flatMap((x) => String(x).split(/[,，、\s]+/)).filter(Boolean);

function parseArgs(argv) {
  const pos = [], flags = {};
  const put = (k, v) => { if (k in flags) { if (!Array.isArray(flags[k])) flags[k] = [flags[k]]; flags[k].push(v); } else flags[k] = v; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) { put(a.slice(2, eq), a.slice(eq + 1)); continue; }
    const k = a.slice(2);
    const n = argv[i + 1];
    if (n !== undefined && !n.startsWith('--')) { put(k, n); i++; } else put(k, true);
  }
  return { pos, flags };
}
const one = (f, k) => { const v = f[k]; return Array.isArray(v) ? v[v.length - 1] : v; };
const all = (f, k) => f[k] === undefined ? [] : Array.isArray(f[k]) ? f[k] : [f[k]];
const has = (f, k) => k in f;

function readJsonArg(v) {
  if (v === true || v === undefined) fail('需要一个 JSON 或 --json <JSON|文件>');
  const s = String(v).trim();
  if (s.startsWith('@')) return JSON.parse(fs.readFileSync(s.slice(1), 'utf8'));
  if (fs.existsSync(s) && fs.statSync(s).isFile()) return JSON.parse(fs.readFileSync(s, 'utf8'));
  return JSON.parse(s);
}
function loadEntries() {
  if (!fs.existsSync(TIMELINE)) return [];
  const out = [];
  fs.readFileSync(TIMELINE, 'utf8').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try { out.push(JSON.parse(line)); } catch (e) { fail('timeline.jsonl 第 ' + (i + 1) + ' 行不是 JSON：' + e.message); }
  });
  return out;
}
function backup(file) {
  if (!fs.existsSync(file)) return;
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0');
  fs.copyFileSync(file, file + '.bak-' + stamp);
}
function writeEntries(entries) {
  fs.mkdirSync(DEEP, { recursive: true });
  backup(TIMELINE);
  fs.writeFileSync(TIMELINE, entries.map((e) => JSON.stringify(e)).join('\n') + (entries.length ? '\n' : ''));
}
function loadRegistry() {
  let tags = {};
  if (fs.existsSync(TAGS)) {
    try { const x = JSON.parse(fs.readFileSync(TAGS, 'utf8')); tags = isObj(x.tags) ? x.tags : {}; } catch (e) { fail('timeline-tags.json 解析失败：' + e.message); }
  }
  for (const n of CANON) if (!tags[n]) tags[n] = { enabled: true, description: DEFAULT_DESC[n] };
  return { tags };
}
function writeRegistry(reg) {
  fs.mkdirSync(DEEP, { recursive: true });
  backup(TAGS);
  fs.writeFileSync(TAGS, JSON.stringify(reg, null, 2) + '\n');
}
const enabledOf = (reg) => new Set(Object.entries(reg.tags).filter(([, v]) => v && v.enabled !== false).map(([k]) => k));

function normBy(v) {
  const map = { 用户: 'user', 雪风: 'assistant', 大肥鱼: 'assistant', 网址: 'url', 其他: 'other' };
  const s = String(v).trim();
  const r = map[s] || s.toLowerCase();
  if (!BY.includes(r)) fail('source.by 只能是 user/assistant/url/other（收到：' + v + '）');
  return r;
}
function normAuth(v) {
  const s = String(v).trim();
  const r = s === '未标' ? '未知' : s;
  if (!AUTH.includes(r)) fail('authenticity 只能是 官方/圈子/其他/未知（收到：' + v + '）');
  return r;
}
function normByList(v) {
  const arr = Array.isArray(v) ? v : [v];
  return [...new Set(arr.map(normBy))];
}
function normDirTokens(v) {
  const out = new Set();
  for (const raw of splitList(Array.isArray(v) ? v : [v])) {
    if (CANON.includes(raw)) { out.add(raw); continue; }
    if (ALIASES[raw]) { ALIASES[raw].forEach((x) => out.add(x)); continue; }
    fail('未知方向：' + raw + '（可用：' + CANON.join('/') + '；别名：生活、外部资料、知识技术）');
  }
  return out;
}
function normLabels(v) {
  if (!Array.isArray(v)) fail('labels 必须是数组');
  const out = [];
  for (const raw of splitList(v)) {
    if (CANON.includes(raw)) { if (!out.includes(raw)) out.push(raw); continue; }
    if (ALIASES[raw]) { for (const x of ALIASES[raw]) if (!out.includes(x)) out.push(x); continue; }
    fail('未知方向标签：' + raw + '（只允许：' + CANON.join('/') + '）');
  }
  if (!out.length) fail('labels 至少一个方向');
  return out;
}
function normContent(c) {
  if (!isObj(c)) fail('content 必须是对象');
  for (const k of Object.keys(c)) if (!['type', 'subtype'].includes(k)) fail('content 不允许字段：' + k);
  if (!Object.prototype.hasOwnProperty.call(CT, c.type)) fail('content.type 只能是：' + Object.keys(CT).join('/') + '（收到：' + c.type + '；引用只作方向标签）');
  if (c.subtype !== undefined) {
    if (!isStr(c.subtype)) fail('content.subtype 必须是非空字符串');
    if (!CT[c.type].includes(c.subtype)) fail('content.subtype 对 ' + c.type + ' 只能是：' + (CT[c.type].join('/') || '（无）') + '（收到：' + c.subtype + '）');
  }
  return c.subtype ? { type: c.type, subtype: c.subtype } : { type: c.type };
}
function normSource(s) {
  if (!isObj(s)) fail('source 必须是对象');
  for (const k of Object.keys(s)) if (!['by', 'authenticity', 'attachments'].includes(k)) fail('source 不允许字段：' + k);
  const by = normByList(s.by);
  const authenticity = normAuth(s.authenticity);
  const attachments = s.attachments === undefined ? [] : s.attachments;
  if (!Array.isArray(attachments)) fail('source.attachments 必须是数组');
  const atts = attachments.map((a) => {
    if (!isObj(a)) fail('attachments 项必须是对象');
    for (const k of Object.keys(a)) if (!['type', 'value'].includes(k)) fail('attachments 项不允许字段：' + k);
    if (!['image', 'url', 'file', 'other'].includes(a.type)) fail('attachments.type 只能是 image/url/file/other');
    if (!isStr(a.value)) fail('attachments.value 必须是非空字符串');
    return { type: a.type, value: a.value };
  });
  return { by, authenticity, attachments: atts };
}

function validateEntry(e) {
  const err = [];
  const add = (m) => err.push(m);
  if (!isObj(e)) return ['条目必须是对象'];
  for (const k of Object.keys(e)) if (!TOP.has(k)) add('未知顶层字段：' + k + '（summary 不属于 v1）');
  if (e.schemaVersion !== 1) add('schemaVersion 必须是 1');
  if (!isStr(e.id)) add('id 必填');
  if (!isTs(e.tsFrom)) add('tsFrom 不是合法时间');
  if (!isTs(e.tsTo)) add('tsTo 不是合法时间');
  if (isTs(e.tsFrom) && isTs(e.tsTo) && Date.parse(e.tsFrom) > Date.parse(e.tsTo)) add('tsFrom 不能晚于 tsTo');
  if (!Array.isArray(e.rounds)) add('rounds 必须是数组');
  if (!Array.isArray(e.treeRefs)) add('treeRefs 必须是数组');
  const rounds = Array.isArray(e.rounds) ? e.rounds : [];
  const refs = Array.isArray(e.treeRefs) ? e.treeRefs : [];
  if (!rounds.length && !refs.length) add('rounds 与 treeRefs 至少一个非空');
  const RKEYS = new Set(['session', 'seqFrom', 'seqTo', 'where', 'hash', 'user', 'assistant']);
  rounds.forEach((r, i) => {
    if (!isObj(r)) { add('rounds[' + i + '] 必须是对象'); return; }
    for (const k of Object.keys(r)) if (!RKEYS.has(k)) add('rounds[' + i + '] 未知字段：' + k);
    if (!isStr(r.session)) add('rounds[' + i + '].session 必填');
    if (!isStr(r.where)) add('rounds[' + i + '].where 必填');
    for (const k of ['seqFrom', 'seqTo']) if (r[k] !== undefined && !Number.isFinite(r[k])) add('rounds[' + i + '].' + k + ' 必须是数字');
    for (const side of ['user', 'assistant']) if (r[side] !== undefined) {
      if (!isObj(r[side])) add('rounds[' + i + '].' + side + ' 必须是对象');
      else { for (const k of Object.keys(r[side])) if (!['seq', 'hash'].includes(k)) add('rounds[' + i + '].' + side + ' 未知字段：' + k); if (r[side].seq !== undefined && !Number.isFinite(r[side].seq)) add('rounds[' + i + '].' + side + '.seq 必须是数字'); if (r[side].hash !== undefined && !isStr(r[side].hash)) add('rounds[' + i + '].' + side + '.hash 必须是非空字符串'); }
    }
  });
  const TKEYS = new Set(['kind', 'value', 'hash', 'layer']);
  refs.forEach((r, i) => {
    if (!isObj(r)) { add('treeRefs[' + i + '] 必须是对象'); return; }
    for (const k of Object.keys(r)) if (!TKEYS.has(k)) add('treeRefs[' + i + '] 未知字段：' + k);
    if (!['treeNode', 'where', 'memory'].includes(r.kind)) add('treeRefs[' + i + '].kind 只能是 treeNode/where/memory');
    if (!isStr(r.value)) add('treeRefs[' + i + '].value 必填');
  });
  if (!isObj(e.source)) add('source 必须是对象'); else { for (const k of Object.keys(e.source)) if (!['by', 'authenticity', 'attachments'].includes(k)) add('source 未知字段：' + k); if (!Array.isArray(e.source.by) || e.source.by.some((x) => !BY.includes(x))) add('source.by 必须是 user/assistant/url/other 数组'); if (!AUTH.includes(e.source.authenticity)) add('source.authenticity 不合法'); if (!Array.isArray(e.source.attachments)) add('source.attachments 必须是数组'); }
  if (!isObj(e.content)) add('content 必须是对象'); else { if (!Object.prototype.hasOwnProperty.call(CT, e.content.type)) add('content.type 不合法'); else if (e.content.subtype !== undefined && !CT[e.content.type].includes(e.content.subtype)) add('content.subtype 与 type 不匹配'); for (const k of Object.keys(e.content)) if (!['type', 'subtype'].includes(k)) add('content 未知字段：' + k); }
  if (!Array.isArray(e.labels) || !e.labels.length) add('labels 至少一个方向'); else { if (e.labels.some((x) => !CANON.includes(x))) add('labels 含非规范方向'); if (new Set(e.labels).size !== e.labels.length) add('labels 有重复'); }
  if (!isObj(e.purpose)) add('purpose 必须是对象'); else { for (const k of Object.keys(e.purpose)) if (!['defaultInject', 'refs'].includes(k)) add('purpose 未知字段：' + k); if (typeof e.purpose.defaultInject !== 'boolean') add('purpose.defaultInject 必须是布尔值'); if (e.purpose.refs !== undefined) { if (!Array.isArray(e.purpose.refs)) add('purpose.refs 必须是数组'); else e.purpose.refs.forEach((r, i) => { if (!isObj(r)) { add('purpose.refs[' + i + '] 必须是对象'); return; } for (const k of Object.keys(r)) if (!['kind', 'value'].includes(k)) add('purpose.refs[' + i + '] 未知字段：' + k); if (!['timeline', 'treeNode', 'memory', 'library', 'url', 'other'].includes(r.kind)) add('purpose.refs[' + i + '].kind 不合法'); if (!isStr(r.value)) add('purpose.refs[' + i + '].value 必填'); }); } }
  if (!['pending', 'confirmed'].includes(e.review)) add('review 只能是 pending/confirmed');
  if (!['open', 'closed'].includes(e.status)) add('status 只能是 open/closed');
  if (!isStr(e.title)) add('title 必填');
  if (e.content && e.content.type === '未分类' && e.review !== 'pending') add('未分类必须 review=pending');
  if (e.content && (e.content.type === '其他' || e.content.type === '未分类') && e.content.subtype !== undefined) add('其他/未分类 不能带 subtype');
  if (e.keywords !== undefined && (!Array.isArray(e.keywords) || e.keywords.some((x) => typeof x !== 'string'))) add('keywords 必须是字符串数组');
  if (e.hash !== undefined && !isStr(e.hash)) add('hash 必须是非空字符串');
  if (!isTs(e.createdAt)) add('createdAt 不是合法时间');
  if (!isTs(e.updatedAt)) add('updatedAt 不是合法时间');
  if (e.mergedFrom !== undefined && (!Array.isArray(e.mergedFrom) || e.mergedFrom.some((x) => !isStr(x)))) add('mergedFrom 必须是字符串数组');
  return err;
}
function normalizeForAdd(raw, reg) {
  if (!isObj(raw)) fail('条目必须是 JSON 对象');
  const e = { ...raw };
  const now = new Date().toISOString();
  if (e.schemaVersion === undefined) e.schemaVersion = 1;
  if (e.createdAt === undefined) e.createdAt = now;
  if (e.updatedAt === undefined) e.updatedAt = now;
  if (e.source !== undefined) e.source = normSource(e.source);
  if (e.content !== undefined) e.content = normContent(e.content);
  if (e.labels !== undefined) e.labels = normLabels(e.labels);
  const err = validateEntry(e);
  if (err.length) fail('条目校验失败：\n - ' + err.join('\n - '));
  const en = enabledOf(reg);
  const disabled = e.labels.filter((x) => !en.has(x));
  if (disabled.length) fail('方向标签已停用，不能写入：' + disabled.join('、') + '（先用 tags enable 启用）');
  return e;
}
function mergePatch(e, patch, reg) {
  if (!isObj(patch)) fail('补丁必须是 JSON 对象');
  const allowed = new Set(['rounds', 'treeRefs', 'source', 'labels', 'purpose', 'content', 'title', 'keywords', 'status', 'review', 'tsTo', 'mergedFrom']);
  for (const k of Object.keys(patch)) if (!allowed.has(k)) fail('append/link 不允许补丁字段：' + k + '（id、tsFrom 等不能改）');
  const out = JSON.parse(JSON.stringify(e));
  const concat = (a, b) => [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])];
  if (patch.rounds !== undefined) { if (!Array.isArray(patch.rounds)) fail('rounds 必须是数组'); out.rounds = concat(out.rounds, patch.rounds); }
  if (patch.treeRefs !== undefined) { if (!Array.isArray(patch.treeRefs)) fail('treeRefs 必须是数组'); out.treeRefs = concat(out.treeRefs, patch.treeRefs); }
  if (patch.source !== undefined) {
    if (!isObj(patch.source)) fail('source 必须是对象');
    const s = normSource(patch.source);
    out.source = { by: [...new Set([...(out.source.by || []), ...s.by])], authenticity: s.authenticity, attachments: concat(out.source.attachments, s.attachments) };
  }
  if (patch.labels !== undefined) out.labels = normLabels([...(out.labels || []), ...patch.labels]);
  if (patch.content !== undefined) out.content = normContent(patch.content);
  if (patch.purpose !== undefined) {
    if (!isObj(patch.purpose)) fail('purpose 必须是对象');
    const p = { ...out.purpose };
    if (patch.purpose.defaultInject !== undefined) p.defaultInject = patch.purpose.defaultInject;
    if (patch.purpose.refs !== undefined) { if (!Array.isArray(patch.purpose.refs)) fail('purpose.refs 必须是数组'); p.refs = concat(p.refs, patch.purpose.refs); }
    for (const k of Object.keys(patch.purpose)) if (!['defaultInject', 'refs'].includes(k)) fail('purpose 不允许补丁字段：' + k);
    out.purpose = p;
  }
  if (patch.title !== undefined) out.title = patch.title;
  if (patch.keywords !== undefined) { if (!Array.isArray(patch.keywords)) fail('keywords 必须是数组'); out.keywords = [...new Set([...(out.keywords || []), ...patch.keywords])]; }
  if (patch.status !== undefined) out.status = patch.status;
  if (patch.review !== undefined) out.review = patch.review;
  if (patch.tsTo !== undefined) { if (!isTs(patch.tsTo)) fail('tsTo 不是合法时间'); if (Date.parse(patch.tsTo) > Date.parse(out.tsTo)) out.tsTo = patch.tsTo; }
  if (patch.mergedFrom !== undefined) { if (!Array.isArray(patch.mergedFrom)) fail('mergedFrom 必须是数组'); out.mergedFrom = [...new Set([...(out.mergedFrom || []), ...patch.mergedFrom])]; }
  out.updatedAt = new Date().toISOString();
  out.labels = out.labels || [];
  out.labels = normLabels(out.labels);
  const err = validateEntry(out);
  if (err.length) fail('合并后校验失败：\n - ' + err.join('\n - '));
  const en = enabledOf(reg);
  const disabled = out.labels.filter((x) => !en.has(x));
  if (disabled.length) fail('方向标签已停用，不能写入：' + disabled.join('、'));
  return out;
}

const bj = (ts) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
function dateBounds(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail('--day 需要 YYYY-MM-DD');
  const s = Date.parse(day + 'T00:00:00+08:00');
  if (!Number.isFinite(s)) fail('日期不合法：' + day);
  return [s, s + 86400000 - 1];
}
function parseRange(f) {
  const day = one(f, 'day');
  if (day) { const [s, e] = dateBounds(String(day)); return { start: s, end: e, day: String(day) }; }
  const from = one(f, 'from'), to = one(f, 'to');
  const parse = (v, end) => {
    if (v === undefined) return end ? Infinity : -Infinity;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) { const [s, e] = dateBounds(String(v)); return end ? e : s; }
    const t = Date.parse(String(v)); if (!Number.isFinite(t)) fail('时间不合法：' + v); return t;
  };
  return { start: parse(from, false), end: parse(to, true), day: null };
}
const within = (e, r) => Date.parse(e.tsFrom) <= r.end && Date.parse(e.tsTo) >= r.start;
function labelsEnabled(e, reg) { const en = enabledOf(reg); return e.labels.filter((x) => en.has(x)); }
function formatEntry(e) { return bj(e.tsFrom) + ' ~ ' + bj(e.tsTo) + ' | ' + e.id + ' | ' + e.content.type + (e.content.subtype ? '/' + e.content.subtype : '') + ' | labels:' + e.labels.join(',') + ' | by:' + e.source.by.join('+') + ' | ' + e.title; }

function cmdAdd(f) {
  const raw = readJsonArg(one(f, 'json'));
  const reg = loadRegistry();
  const e = normalizeForAdd(raw, reg);
  const entries = loadEntries();
  if (entries.some((x) => x.id === e.id)) fail('id 已存在：' + e.id);
  entries.push(e); writeEntries(entries);
  console.log('已添加 ' + e.id + '：' + e.title);
}
function cmdAppend(f, cmd) {
  const id = one(f, 'id');
  if (!isStr(id)) fail(cmd + ' 需要 --id <条目id>');
  const patch = readJsonArg(one(f, 'json'));
  const reg = loadRegistry();
  const entries = loadEntries();
  const i = entries.findIndex((x) => x.id === id);
  if (i < 0) fail('找不到条目：' + id);
  entries[i] = mergePatch(entries[i], patch, reg);
  writeEntries(entries);
  console.log('已更新 ' + id + '：' + entries[i].title);
}
function cmdTags(f, pos) {
  const reg = loadRegistry();
  const sub = pos[1] || (has(f, 'disable') ? 'disable' : has(f, 'enable') ? 'enable' : 'list');
  if (sub === 'list') {
    for (const [n, v] of Object.entries(reg.tags)) console.log(n + ': ' + (v.enabled === false ? '停用' : '启用') + ' — ' + (v.description || ''));
    return;
  }
  const raw = sub === 'disable' || sub === 'enable' || sub === 'remove' ? (pos[2] || one(f, sub)) : null;
  if (!raw) fail('用法：tags disable|enable|remove <方向>');
  const names = [...normDirTokens([raw])];
  if (!names.length) fail('未知方向：' + raw);
  const enable = sub === 'enable';
  for (const n of names) { if (!reg.tags[n]) fail('未知方向：' + n); reg.tags[n].enabled = enable ? true : false; }
  writeRegistry(reg);
  console.log((enable ? '已启用：' : '已停用（只影响检索，不删原记忆）：') + names.join('、'));
}
function cmdValidate() {
  const entries = loadEntries(); let bad = 0;
  for (const e of entries) { const errs = validateEntry(e); if (errs.length) { bad++; console.log('✗ ' + (e.id || '?') + '：' + errs.join('；')); } }
  if (!entries.length) console.log('timeline 为空');
  else console.log(entries.length + ' 条，' + (entries.length - bad) + ' 条通过' + (bad ? '，' + bad + ' 条失败' : ''));
  if (bad) process.exitCode = 1;
}
function dayView(f, r, entries, reg) {
  const day = r.day; const [start, end] = [r.start, r.end];
  const inDay = entries.filter((e) => within(e, r));
  const counts = {};
  for (const e of inDay) { const t = e.content.type; counts[t] = counts[t] || { total: 0, subtypes: {} }; counts[t].total++; if (e.content.subtype) counts[t].subtypes[e.content.subtype] = (counts[t].subtypes[e.content.subtype] || 0) + 1; }
  let turns = null, covered = 0, unclassified = null, source = 'diary';
  // 0.73.4：按天轮数先读对话原文文件；没有新文件（旧测试/旧库）才回落 diary turn。
  const dp = path.join(MEM, 'deep', 'dialogue', day + '.jsonl');
  if (fs.existsSync(dp)) {
    let rows = [];
    try { rows = fs.readFileSync(dp, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x && x.kind === 'dialogue'); } catch { rows = []; }
    turns = rows.length; source = 'dialogue';
    const wheres = new Set(rows.map((x) => x.where).filter(Boolean));
    const shas = new Set(rows.map((x) => x.sourceHash).filter(Boolean));
    const coveredSet = new Set();
    for (const e of inDay) for (const rnd of e.rounds || []) {
      if (rnd.where && wheres.has(rnd.where)) coveredSet.add('w:' + rnd.where);
      else if (rnd.hash && shas.has(rnd.hash)) coveredSet.add('h:' + rnd.hash);
    }
    covered = coveredSet.size; unclassified = Math.max(0, turns - covered);
  }
  if (source === 'diary') {
    const ym = day.slice(0, 7); const dpOld = path.join(DIARY, ym + '.jsonl');
    if (fs.existsSync(dpOld)) {
      const diary = fs.readFileSync(dpOld, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && x.kind === 'turn' && Date.parse(x.ts) >= start && Date.parse(x.ts) <= end);
      turns = diary.length;
      const wheres = new Set(diary.map((x) => x.where).filter(Boolean));
      const coveredSet = new Set();
      for (const e of inDay) for (const rnd of e.rounds || []) if (rnd.where && wheres.has(rnd.where)) coveredSet.add(rnd.where);
      covered = coveredSet.size; unclassified = Math.max(0, turns - covered);
    }
  }
  const out = { date: day, timezone: 'Asia/Shanghai', counts, diaryTurns: turns, source, labeledTurns: covered, unclassifiedTurns: unclassified, entries: inDay };
  if (has(f, 'json')) { console.log(JSON.stringify(out, null, 2)); return; }
  console.log('按天视图 ' + day + '（Asia/Shanghai）');
  if (turns !== null) console.log((source === 'dialogue' ? 'dialogue' : 'diary') + ' turns: ' + turns + '；已标:' + covered + '；未分类:' + unclassified);
  for (const [t, info] of Object.entries(counts)) console.log('  ' + t + ': ' + info.total + (Object.keys(info.subtypes).length ? '（' + Object.entries(info.subtypes).map(([k, v]) => k + ' ' + v).join(' / ') + '）' : ''));
  for (const e of inDay) console.log('  ' + formatEntry(e));
  if (!inDay.length) console.log('  （当天没有标签条目）');
}
function dialogueRowsInRange(r) {
  const dir = path.join(MEM, 'deep', 'dialogue');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
    const ds = Date.parse(f.slice(0, 10) + 'T00:00:00+08:00');
    if (!(ds + 86400000 - 1 >= r.start && ds <= r.end)) continue;
    let rows = [];
    try { rows = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } catch { continue; }
    for (const x of rows) if (x && x.kind === 'dialogue' && Date.parse(x.ts) >= r.start && Date.parse(x.ts) <= r.end) out.push(x);
  }
  return out.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}
function worklogEvidenceFor(rows, gapMin = 10) {
  const dir = path.join(MEM, 'behavior', 'worklog');
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  const byDay = new Map();
  for (const x of rows) {
    const day = x && x.ts ? new Date(Date.parse(x.ts) + 8 * 3600000).toISOString().slice(0, 10) : '';
    if (!day) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(x);
  }
  for (const [day, rr] of byDay) {
    const file = path.join(dir, day + '.md');
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^-\s*(\d{1,2}):(\d{2})\s*[｜|]\s*(.*)$/.exec(line);
      if (!m) continue;
      const at = Date.parse(day + 'T' + m[1].padStart(2, '0') + ':' + m[2] + ':00+08:00');
      if (!Number.isFinite(at)) continue;
      let best = null, tie = false;
      for (const x of rr) {
        const t = Date.parse(x.ts); if (!Number.isFinite(t)) continue;
        const dd = Math.abs(t - at);
        if (!best || dd < best.d) { best = { d: dd, x }; tie = false; }
        else if (dd === best.d) tie = true;
      }
      if (!best || tie || best.d > gapMin * 60000) continue;
      const id = best.x.id;
      if (!out.has(id)) out.set(id, []);
      out.get(id).push({ line: line.trim(), gapMin: Math.round(best.d / 60000 * 10) / 10, at: new Date(at).toISOString() });
    }
  }
  return out;
}
function timeEdgeSuggestions(rows) {
  const out = new Map();
  const dayOf = (x) => new Date(Date.parse(x.ts) + 8 * 3600000).toISOString().slice(0, 10);
  const byDay = new Map();
  for (const x of rows) { const d = dayOf(x); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(x); }
  const GREET = /(早上好|上午好|中午好|下午好|晚上好|早安|早啊|早呀|你好|你好呀|哈喽)/;
  const NIGHT = /(晚安|先睡|去睡|睡了|睡觉|明天见|拜拜|下线)/;
  for (const [day, rr] of byDay) {
    rr.sort((a, b) => (Number(a.round) || 0) - (Number(b.round) || 0));
    const first = rr[0], last = rr[rr.length - 1];
    const shortOne = (x) => { const u = String(x.user || '').trim(); return !u.includes('\n') && [...u].length <= 20; };
    if (first && shortOne(first) && GREET.test(String(first.user || ''))) out.set(first.id, { position: 'first', subtype: '打招呼', matched: String(first.user).match(GREET)[0] });
    if (last && last.id !== first?.id && shortOne(last) && NIGHT.test(String(last.user || ''))) out.set(last.id, { position: 'last', subtype: '睡觉', matched: String(last.user).match(NIGHT)[0] });
  }
  return out;
}
const WORK_STRONG_TOOLS = new Set(['write', 'edit', 'apply_patch']);
function normSessionKey(s) { return String(s || '').replace(/^session[-_]/, ''); }
function decodeZstdFrames(file) {
  const buf = fs.readFileSync(file); const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  const offs = []; let at = 0; while ((at = buf.indexOf(magic, at)) >= 0) { offs.push(at); at += 4; }
  let ev = [], carry = '';
  for (let i = 0; i < offs.length; i++) {
    try {
      const out = zlib.zstdDecompressSync(buf.subarray(offs[i], i + 1 < offs.length ? offs[i + 1] : buf.length)).toString('utf8');
      const z = carry + out, L = z.split('\n'); carry = L.pop();
      for (const l of L) if (l.trim()) ev.push(JSON.parse(l));
    } catch {}
  }
  return ev;
}
function rawSessionFilesFor(wanted) {
  const out = []; const host = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'sessions');
  function walk(dir, depth) {
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(fp, depth + 1); continue; }
      if (!e.name.endsWith('.jsonl.zstd')) continue;
      const raw = e.name.replace(/(?:\.jsonl)?\.zstd$/, '').replace(/^session[-_]/, '');
      if (!wanted.size || wanted.has(raw) || wanted.has(normSessionKey(path.basename(path.dirname(fp))))) out.push(fp);
    }
  }
  walk(host, 0);
  const arch = path.join(MEM, 'assets', 'raw-sessions');
  try { for (const f of fs.readdirSync(arch)) if (f.endsWith('.jsonl.zstd')) { const raw = f.replace(/(?:\.jsonl)?\.zstd$/, '').replace(/^session[-_]/, ''); out.push(path.join(arch, f)); } } catch {}
  return [...new Set(out)];
}
function workToolSignalsFor(rows) {
  const out = new Map(); if (!rows.length) return out;
  const wanted = new Set(rows.map((r) => normSessionKey(r.session)).filter(Boolean));
  const bySess = new Map();
  for (const r of rows) { const k = normSessionKey(r.session); if (!bySess.has(k)) bySess.set(k, []); bySess.get(k).push(r); }
  const files = rawSessionFilesFor(wanted);
  const seen = new Set();
  for (const file of files) {
    let ev = []; try { ev = decodeZstdFrames(file); } catch { continue; }
    if (!ev.length) continue;
    const hdr = ev.find((x) => x.type === 'session');
    const sid = normSessionKey(hdr?.id || path.basename(file).replace(/(?:\.jsonl)?\.zstd$/, ''));
    const rr = bySess.get(sid); if (!rr) continue;
    const seenKey = sid + '|' + file; if (seen.has(seenKey)) continue; seen.add(seenKey);
    const dis = ev.filter((x) => x && x.type === 'tool/ptc-dispatch' && x.data && x.data.name).map((x) => ({ seq: Number(x.seq), name: String(x.data.name) }));
    for (const r of rr) {
      const names = new Set((Array.isArray(r.tools) ? r.tools : []).filter((n) => n && n !== 'run_code'));
      const from = Number(r.seqFrom), to = Number(r.seqTo);
      if (Number.isFinite(from) && Number.isFinite(to)) for (const d of dis) if (d.seq >= from && d.seq <= to) names.add(d.name);
      const tools = [...names].filter((n) => WORK_STRONG_TOOLS.has(n));
      if (tools.length) out.set(r.id, { level: 'high', tools: tools.sort() });
    }
  }
  return out;
}
function cmdBackfill(f) {
  if (!has(f, 'day') && !has(f, 'from') && !has(f, 'to')) fail('backfill 需要 --day 或 --from/--to（不自动全库扫）');
  const r = parseRange(f);
  const entries = loadEntries();
  const cw = new Set(), ch = new Set();
  for (const e of entries) for (const rnd of e.rounds || []) {
    if (rnd.where) cw.add(String(rnd.where));
    if (rnd.hash) ch.add(String(rnd.hash));
  }
  const rows = dialogueRowsInRange(r);
  const open = rows.filter((x) => !((x.where && cw.has(String(x.where))) || (x.sourceHash && ch.has(String(x.sourceHash)))));
  const gapRaw = Number(one(f, 'gap'));
  const gapMin = Number.isFinite(gapRaw) && gapRaw > 0 ? Math.min(60, gapRaw) : 10;
  const ev = worklogEvidenceFor(open, gapMin);
  const edge = timeEdgeSuggestions(open);
  const toolSig = (has(f, 'tool-signal') || has(f, 'without-tool-signal')) ? workToolSignalsFor(open) : new Map();
  const onlyWorklog = has(f, 'worklog');
  const withoutWorklog = has(f, 'without-worklog');
  if (onlyWorklog && withoutWorklog) fail('--worklog 和 --without-worklog 不能一起给');
  let pool = open;
  if (onlyWorklog) pool = pool.filter((x) => ev.has(x.id));
  if (withoutWorklog) pool = pool.filter((x) => !ev.has(x.id));
  if (has(f, 'time-edge')) pool = pool.filter((x) => edge.has(x.id));
  if (has(f, 'without-time-edge')) pool = pool.filter((x) => !edge.has(x.id));
  if (has(f, 'tool-signal')) pool = pool.filter((x) => toolSig.has(x.id));
  if (has(f, 'without-tool-signal')) pool = pool.filter((x) => !toolSig.has(x.id));
  const lim = Math.max(1, Math.min(500, Number(one(f, 'limit')) || 40));
  const candidates = pool.slice(0, lim).map((x) => ({
    dialogueId: x.id, ts: x.ts, round: x.round, session: x.session, where: x.where || '', sourceHash: x.sourceHash || '',
    user: String(x.user || '').slice(0, 160), assistant: String(x.assistant || '').slice(0, 160),
    attemptCount: Array.isArray(x.attempts) ? x.attempts.length : 0,
    ...(ev.has(x.id) ? { worklogEvidence: ev.get(x.id), suggested: { content: { type: '工作' }, labels: ['工作'], review: 'pending' } } : {}),
    ...(edge.has(x.id) ? { timeEdgeEvidence: edge.get(x.id), suggested: { content: { type: '日常', subtype: edge.get(x.id).subtype }, labels: ['日常'], review: 'pending' } } : {}),
    ...(toolSig.has(x.id) ? { workToolSignal: toolSig.get(x.id), ...(!ev.has(x.id) && !edge.has(x.id) ? { suggested: { content: { type: '工作' }, labels: ['工作'], review: 'pending' } } : {}) } : {}),
  }));
  const out = {
    range: { from: has(f, 'day') ? one(f, 'day') : one(f, 'from') || null, to: has(f, 'day') ? one(f, 'day') : one(f, 'to') || null },
    totalDialogueRounds: rows.length, covered: rows.length - open.length, uncovered: open.length,
    worklogMatched: open.filter((x) => ev.has(x.id)).length, worklogGapMin: gapMin,
    timeEdgeMatched: open.filter((x) => edge.has(x.id)).length,
    workToolSignalMatched: toolSig.size,
    mode: [onlyWorklog ? 'worklog-high-confidence' : '', withoutWorklog ? 'without-worklog' : '', has(f, 'time-edge') ? 'time-edge-high-confidence' : '', has(f, 'without-time-edge') ? 'without-time-edge' : '', has(f, 'tool-signal') ? 'tool-signal-high-confidence' : '', has(f, 'without-tool-signal') ? 'without-tool-signal' : ''].filter(Boolean).join('+') || 'all-uncovered',
    returned: candidates.length,
    note: 'dry-run 候选：只列未覆盖的对话轮，不写 timeline、不自动打标签。--worklog 按 worklog HH:mm 与轮次 ts 绝对差 ≤ gap 分钟的唯一最近匹配做高置信筛选（建议仍 review=pending，人工确认后再 confirmed）。',
    candidates,
  };
  if (has(f, 'json')) { console.log(JSON.stringify(out, null, 2)); return; }
  console.log('标签条目回填候选（dry-run；只列未覆盖的轮，不写文件）');
  console.log('对话轮 ' + out.totalDialogueRounds + '；已覆盖 ' + out.covered + '；未覆盖 ' + out.uncovered + '；worklog 对上 ' + out.worklogMatched + '；time-edge 对上 ' + out.timeEdgeMatched + '；work-tool signal 对上 ' + out.workToolSignalMatched + '（显示 ' + out.returned + '）');
  for (const c of candidates) console.log('  ' + c.dialogueId + ' | ' + c.ts + ' | ' + c.user.replace(/\s+/g, ' ').slice(0, 50) + ' | ' + (c.assistant || '').replace(/\s+/g, ' ').slice(0, 60) + (c.worklogEvidence ? ' | worklog×' + c.worklogEvidence.length : '') + (c.workToolSignal ? ' | tool:' + c.workToolSignal.tools.join(',') : ''));
  if (!candidates.length) console.log('  （没有符合条件的候选）');
}
function cmdQuery(f) {
  const r = parseRange(f);
  const reg = loadRegistry();
  const entries = loadEntries();
  if (r.day) { dayView(f, r, entries, reg); return; }
  const type = one(f, 'type') || null; const subtype = one(f, 'subtype') || null;
  const dirs = [...normDirTokens([...all(f, 'direction'), ...all(f, 'tag')])];
  const source = one(f, 'source'); const auth = one(f, 'authenticity');
  const daily = has(f, 'daily') || has(f, 'include-daily');
  const explicit = Boolean(dirs.length || type || subtype);
  const sBy = source !== undefined ? normBy(source) : null; const sAuth = auth !== undefined ? normAuth(auth) : null;
  const hits = entries.filter((e) => {
    if (!within(e, r)) return false;
    if (!explicit && !daily && (e.content.type === '日常' || e.purpose.defaultInject === false)) return false;
    if (type && e.content.type !== type) return false;
    if (subtype && e.content.subtype !== subtype) return false;
    if (dirs.length && !dirs.some((d) => labelsEnabled(e, reg).includes(d))) return false;
    if (sBy && !e.source.by.includes(sBy)) return false;
    if (sAuth && e.source.authenticity !== sAuth) return false;
    return true;
  }).sort((a, b) => Date.parse(a.tsFrom) - Date.parse(b.tsFrom));
  if (has(f, 'json')) { console.log(JSON.stringify(hits, null, 2)); return; }
  console.log('命中 ' + hits.length + ' 条（' + (explicit || daily ? '显式查询' : '普通查询，默认不带日常') + '）');
  for (const e of hits) console.log('  ' + formatEntry(e));
}
const HELP = [
  '用法：node tools/timeline.mjs <command> [options]',
  '  add    --json <JSON|@文件>',
  '  append --id <id> --json <补丁JSON|@文件>',
  '  link   --id <id> --json <含 treeRefs 的补丁>',
  '  query  [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--day YYYY-MM-DD] [--type T] [--subtype S] [--direction D] [--tag T] [--source user|assistant|url|other] [--authenticity 官方|圈子|其他|未知] [--daily] [--json]',
  '  backfill [--day YYYY-MM-DD | --from/--to] [--limit N] [--worklog|--without-worklog] [--time-edge|--without-time-edge] [--tool-signal|--without-tool-signal] [--gap N] [--json]  # dry-run；worklog/时位文本筛高置信',
  '  tags   [list] | disable <方向> | enable <方向> | remove <方向>',
  '  validate',
  '',
  '数据：' + TIMELINE + '；标签登记：' + TAGS + '；默认按北京时间。',
  'add 的 JSON 见 docs/计划-标签条目.md §3.1；正式方向：' + CANON.join('、') + '；别名：生活→日常、外部资料→引用、知识技术→知识+技术。',
  '普通 query 默认不带日常；显式 --type 日常 / --direction 日常 / --tag 生活 会返回日常。'
].join('\n');
function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') { console.log(HELP); return; }
  if (cmd === 'add') return cmdAdd(flags);
  if (cmd === 'append' || cmd === 'link') return cmdAppend(flags, cmd);
  if (cmd === 'query') return cmdQuery(flags);
  if (cmd === 'backfill') return cmdBackfill(flags);
  if (cmd === 'tags') return cmdTags(flags, pos);
  if (cmd === 'validate') return cmdValidate();
  fail('未知命令：' + cmd + '\n' + HELP);
}
try { main(); } catch (e) { console.error('✗ ' + e.message); process.exit(1); }
