// 标签条目 / 时间目录 v1 CLI 测试（DSH_MEMORY_DIR 隔离，不碰真实记忆）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'tools', 'timeline.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'timeline-test-'));
const env = { ...process.env, DSH_MEMORY_DIR: tmp };
env.DSH_HOME = path.join(tmp, 'home');
const diaryDir = path.join(tmp, 'behavior', 'diary');
fs.mkdirSync(diaryDir, { recursive: true });
const diaryTurns = [
  { kind: 'turn', ts: '2026-12-12T00:32:00.000Z', where: 's1#0-1', user: '你好' },
  { kind: 'turn', ts: '2026-12-12T08:54:00.000Z', where: 's1#3-13', user: '做计划' },
  { kind: 'turn', ts: '2026-12-12T12:00:00.000Z', where: 's1#14-15', user: '另一轮' },
];
fs.writeFileSync(path.join(diaryDir, '2026-12.jsonl'), diaryTurns.map((x) => JSON.stringify(x)).join('\n') + '\n');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
  return { code: r.status, out: String(r.stdout || ''), err: String(r.stderr || '') };
}
const J = (o) => JSON.stringify(o);
const base = (id, extra = {}) => ({
  id, tsFrom: '2026-12-12T08:54:00.000Z', tsTo: '2026-12-12T10:08:00.000Z',
  rounds: [{ session: 's1', seqFrom: 3, seqTo: 13, where: 's1#3-13', user: { seq: 3 }, assistant: { seq: 13 } }],
  treeRefs: [],
  source: { by: ['用户', '雪风'], authenticity: '未标', attachments: [] },
  content: { type: '工作', subtype: '做计划' },
  labels: ['工作'],
  purpose: { defaultInject: true, refs: [] },
  review: 'confirmed', status: 'closed', title: id + ' 标题', keywords: ['测试'],
  ...extra,
});

try {
  // 1) add：中文别名、默认字段、标签扩展
  const l1 = base('L1', { labels: ['工作', '知识技术', 'DSH'] });
  let r = run(['add', '--json', J(l1)]);
  ok('add L1 成功', r.code === 0, r.err || r.out);
  r = run(['add', '--json', J(base('D1', {
    tsFrom: '2026-12-12T00:32:00.000Z', tsTo: '2026-12-12T00:32:00.000Z',
    rounds: [{ session: 's1', seqFrom: 0, seqTo: 1, where: 's1#0-1' }],
    content: { type: '日常', subtype: '打招呼' }, labels: ['生活'],
    purpose: { defaultInject: false, refs: [] },
  }))]);
  ok('add D1 成功', r.code === 0, r.err || r.out);
  r = run(['add', '--json', J(base('L2', {
    tsFrom: '2026-12-12T14:23:00.000Z', tsTo: '2026-12-12T14:32:00.000Z',
    rounds: [{ session: 's1', seqFrom: 14, seqTo: 15, where: 's1#14-15' }],
    source: { by: ['url', 'assistant'], authenticity: '圈子', attachments: [{ type: 'url', value: 'https://example.test/x' }] },
    content: { type: '知识技术', subtype: '技术' }, labels: ['引用'], title: '外部资料'
  }))]);
  ok('add L2 成功', r.code === 0, r.err || r.out);
  const added = fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  ok('文件中 3 条', added.length === 3);
  ok('source/by 中文归一', J(added.find((x) => x.id === 'L1').source.by) === J(['user', 'assistant']));
  ok('authenticity 未标归一为未知', added.find((x) => x.id === 'L1').source.authenticity === '未知');
  ok('知识技术展开为 知识+技术', J(added.find((x) => x.id === 'L1').labels) === J(['工作', '知识', '技术', 'DSH']));
  ok('生活归一为 日常', J(added.find((x) => x.id === 'D1').labels) === J(['日常']));
  ok('默认时间戳写入', typeof added[0].createdAt === 'string' && typeof added[0].updatedAt === 'string');

  // 2) query：默认不带日常，显式方向/类型/标签/别名带；来源过滤
  const q = (args) => { const rr = run(['query', '--json', ...args]); let out = null; try { out = JSON.parse(rr.out); } catch {} return { ...rr, data: out, ids: out ? out.map((x) => x.id) : [] }; };
  let qr = q([]);
  ok('默认 query 2 条（不含日常）', qr.code === 0 && qr.data && qr.ids.length === 2 && !qr.ids.includes('D1'), qr.err || qr.out);
  qr = q(['--type', '日常']);
  ok('--type 日常 返回 D1', qr.ids.length === 1 && qr.ids[0] === 'D1', qr.out);
  qr = q(['--direction', '生活']);
  ok('--direction 生活 别名返回 D1', qr.ids.length === 1 && qr.ids[0] === 'D1', qr.out);
  qr = q(['--daily']);
  ok('--daily 返回 3 条', qr.ids.length === 3, qr.out);
  qr = q(['--tag', 'DSH']);
  ok('--tag DSH 返回 L1', qr.ids.length === 1 && qr.ids[0] === 'L1', qr.out);
  qr = q(['--tag', '知识技术']);
  ok('--tag 知识技术 别名命中 L1', qr.ids.length === 1 && qr.ids[0] === 'L1', qr.out);
  qr = q(['--source', 'url']);
  ok('--source url 返回 L2', qr.ids.length === 1 && qr.ids[0] === 'L2', qr.out);
  qr = q(['--source', '用户', '--daily']);
  ok('--source 用户 别名 + daily 命中 D1/L1', qr.ids.length === 2 && qr.ids.includes('D1') && qr.ids.includes('L1'), qr.out);

  // 3) 按天视图：3 轮 diary，已标 2，未分类 1
  r = run(['query', '--day', '2026-12-12', '--json']);
  let dv = null; try { dv = JSON.parse(r.out); } catch {}
  ok('day 视图退出 0 且 JSON 可解析', r.code === 0 && !!dv, r.err || r.out);
  if (dv) {
    ok('day diaryTurns=3', dv.diaryTurns === 3);
    ok('day labeledTurns=3', dv.labeledTurns === 3);
    ok('day unclassifiedTurns=0', dv.unclassifiedTurns === 0);
    ok('day 日常计数 1', dv.counts['日常'] && dv.counts['日常'].total === 1);
    ok('day 工作计数 1', dv.counts['工作'] && dv.counts['工作'].subtypes['做计划'] === 1);
  }

  // 4) 停用标签：DSH 不参与检索，但原条目仍在；新增带停用标签失败
  r = run(['tags', 'disable', 'DSH']);
  ok('tags disable 成功', r.code === 0, r.err || r.out);
  qr = q(['--tag', 'DSH']);
  ok('停用后 --tag DSH 0 条', qr.ids.length === 0, qr.out);
  const before = fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8');
  r = run(['add', '--json', J(base('L3', { labels: ['DSH'] }))]);
  ok('停用标签不能 add', r.code !== 0 && /停用/.test(r.err), r.err || r.out);
  ok('失败 add 未改文件', fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8') === before);
  r = run(['tags', 'enable', 'DSH']);
  ok('tags enable 成功', r.code === 0, r.err || r.out);
  qr = q(['--tag', 'DSH']);
  ok('恢复后 --tag DSH 返回 L1', qr.ids.length === 1 && qr.ids[0] === 'L1', qr.out);

  // 5) append 合并 rounds/source/labels/refs；link 挂 treeRefs；validate 通过
  r = run(['append', '--id', 'L1', '--json', J({
    rounds: [{ session: 's1', seqFrom: 14, seqTo: 15, where: 's1#14-15' }],
    labels: ['学习'],
    source: { by: ['url'], authenticity: '官方', attachments: [{ type: 'url', value: 'https://example.test/y' }] },
    purpose: { refs: [{ kind: 'url', value: 'https://example.test/y' }] }, tsTo: '2026-12-12T16:00:00.000Z'
  })]);
  ok('append 成功', r.code === 0, r.err || r.out);
  let l1After = JSON.parse(fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8').trim().split('\n').find((x) => JSON.parse(x).id === 'L1'));
  ok('append rounds 2 条', l1After.rounds.length === 2);
  ok('append labels 合并', ['工作', '知识', '技术', 'DSH', '学习'].every((x) => l1After.labels.includes(x)));
  ok('append source.by 合并并保留 url', ['user', 'assistant', 'url'].every((x) => l1After.source.by.includes(x)));
  ok('append source.attachments 合并', l1After.source.attachments.length === 1);
  ok('append purpose.refs 合并', l1After.purpose.refs.length === 1);
  ok('append tsTo 延后', l1After.tsTo === '2026-12-12T16:00:00.000Z');
  r = run(['link', '--id', 'L2', '--json', J({ treeRefs: [{ kind: 'treeNode', value: 'node-x' }] })]);
  ok('link 成功', r.code === 0, r.err || r.out);
  let l2After = JSON.parse(fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8').trim().split('\n').find((x) => JSON.parse(x).id === 'L2'));
  ok('link treeRefs 增加', l2After.treeRefs.length === 1 && l2After.treeRefs[0].value === 'node-x');
  r = run(['validate']);
  ok('validate 通过', r.code === 0, r.err || r.out);

  // 6) 坏条目拒绝（summary 字段、未知方向、未分类无 pending）
  r = run(['add', '--json', J(base('BAD1', { summary: '不允许' }))]);
  ok('summary 字段被拒绝', r.code !== 0 && /未知顶层字段/.test(r.err), r.err || r.out);
  r = run(['add', '--json', J(base('BAD2', { labels: ['不存在'] }))]);
  ok('未知方向被拒绝', r.code !== 0 && /未知方向标签/.test(r.err), r.err || r.out);
  r = run(['add', '--json', J(base('BAD3', { content: { type: '未分类' }, review: 'confirmed' }))]);
  ok('未分类必须 pending', r.code !== 0 && /未分类必须 review=pending/.test(r.err), r.err || r.out);

  // 7) 0.73.4：有 deep/dialogue 时按天轮数/已标优先读它（不再只读 diary 的 3 条）
  const ddir = path.join(tmp, 'deep', 'dialogue');
  fs.mkdirSync(ddir, { recursive: true });
  const dRec = (id, round, where, sourceHash) => JSON.stringify({ kind: 'dialogue', id, day: '2026-12-12', round, ts: '2026-12-12T0' + round + ':00:00.000Z', where, sourceHash, hash: 'dh' + round, user: 'u', assistant: 'a' });
  fs.writeFileSync(path.join(ddir, '2026-12-12.jsonl'), [
    dRec('D-20261212-0001', 1, 's1#0-1', 'h0'),
    dRec('D-20261212-0002', 2, 's1#3-13', 'h1'),
    dRec('D-20261212-0003', 3, 's1#14-15', 'h2'),
    dRec('D-20261212-0004', 4, 's1#99-100', 'h3'),
    '',
  ].join('\n'), 'utf8');
  r = run(['query', '--day', '2026-12-12', '--json']);
  let dv2 = null; try { dv2 = JSON.parse(r.out); } catch {}
  ok('有 dialogue 时 day 视图 source=dialogue、turns=4', r.code === 0 && dv2 && dv2.source === 'dialogue' && dv2.diaryTurns === 4, r.err || r.out);
  ok('dialogue 按 where 去重配对：已标 3 / 未分类 1', dv2 && dv2.labeledTurns === 3 && dv2.unclassifiedTurns === 1, JSON.stringify(dv2 && [dv2.labeledTurns, dv2.unclassifiedTurns]));

  // 8) 0.73.4：backfill 只列未覆盖对话轮（dry-run），不写 timeline、不自动打标签
  const beforeBackfill = fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8');
  r = run(['backfill', '--day', '2026-12-12', '--json']);
  let bf = null; try { bf = JSON.parse(r.out); } catch {}
  ok('backfill 候选 total/covered/uncovered = 4/3/1', r.code === 0 && bf && bf.totalDialogueRounds === 4 && bf.covered === 3 && bf.uncovered === 1, r.err || r.out);
  ok('backfill 候选就是未覆盖的 D-20261212-0004', bf && bf.candidates?.length === 1 && bf.candidates[0].dialogueId === 'D-20261212-0004' && bf.candidates[0].user === 'u', JSON.stringify(bf && bf.candidates));
  ok('backfill 是 dry-run：timeline 原封不动', fs.readFileSync(path.join(tmp, 'deep', 'timeline.jsonl'), 'utf8') === beforeBackfill);
  r = run(['backfill']);
  ok('backfill 不给日期范围会拒绝', r.code !== 0 && /需要 --day/.test(r.err), r.err || r.out);

  // 9) 0.73.4：worklog 的 HH:mm 与对话轮 ts 高置信相配（唯一最近、≤gap 分钟）
  const wlogDir = path.join(tmp, 'behavior', 'worklog');
  fs.mkdirSync(wlogDir, { recursive: true });
  fs.writeFileSync(path.join(wlogDir, '2026-12-12.md'), '# 2026-12-12 工作日志\n\n- 12:00 ｜ 对上了未覆盖轮的工作 ｜ 产物：x ｜ 验过\n', 'utf8');
  r = run(['backfill', '--day', '2026-12-12', '--worklog', '--json']);
  let bw = null; try { bw = JSON.parse(r.out); } catch {}
  ok('backfill --worklog 只返回 worklog 对上的未覆盖轮', r.code === 0 && bw && bw.mode === 'worklog-high-confidence' && bw.worklogMatched === 1 && bw.candidates.length === 1 && bw.candidates[0].dialogueId === 'D-20261212-0004', r.err || r.out);
  ok('worklog 候选带证据/gap/建议 pending 工作', bw && bw.candidates[0].worklogEvidence?.[0]?.gapMin <= 10 && bw.candidates[0].suggested?.content?.type === '工作' && bw.candidates[0].suggested?.review === 'pending', JSON.stringify(bw && bw.candidates[0]));
  r = run(['backfill', '--day', '2026-12-12', '--without-worklog', '--json']);
  let bwo = null; try { bwo = JSON.parse(r.out); } catch {}
  ok('backfill --without-worklog 留下剩余候选', r.code === 0 && bwo && bwo.mode === 'without-worklog' && bwo.candidates.length === 0 && bwo.worklogMatched === 1, r.err || r.out);

  // 10) 0.73.4：当天第一轮打招呼 / 最后一轮晚安 → 时间边界高置信日常候选
  const edgeRows = [
    { kind: 'dialogue', id: 'D-20261211-0001', day: '2026-12-11', round: 1, ts: '2026-12-11T00:00:00.000Z', where: 's1#1-2', sourceHash: 'e1', user: '晚上好，雪风大人', assistant: '晚上好' },
    { kind: 'dialogue', id: 'D-20261211-0002', day: '2026-12-11', round: 2, ts: '2026-12-11T01:00:00.000Z', where: 's1#3-4', sourceHash: 'e2', user: '随便做点事', assistant: '好' },
    { kind: 'dialogue', id: 'D-20261211-0003', day: '2026-12-11', round: 3, ts: '2026-12-11T02:00:00.000Z', where: 's1#5-6', sourceHash: 'e3', user: '晚安，雪风大人', assistant: '晚安' },
  ];
  fs.writeFileSync(path.join(ddir, '2026-12-11.jsonl'), edgeRows.map((x) => JSON.stringify(x)).join('\n') + '\n', 'utf8');
  r = run(['backfill', '--day', '2026-12-11', '--time-edge', '--json']);
  let te = null; try { te = JSON.parse(r.out); } catch {}
  ok('--time-edge 只取边界文案相符的 2 条日常', r.code === 0 && te && te.timeEdgeMatched === 2 && te.candidates.length === 2 && te.candidates[0].suggested?.content?.subtype === '打招呼' && te.candidates[1].suggested?.content?.subtype === '睡觉', r.err || r.out);
  r = run(['backfill', '--day', '2026-12-11', '--without-time-edge', '--json']);
  let te2 = null; try { te2 = JSON.parse(r.out); } catch {}
  ok('--without-time-edge 留下非边界的 1 条', r.code === 0 && te2 && te2.candidates.length === 1 && te2.candidates[0].dialogueId === 'D-20261211-0002', r.err || r.out);
  // 合并失败重试后，整轮是多行的/含正事的，不能因为其中有「晚上好」就自动归日常。
  fs.writeFileSync(path.join(ddir, '2026-12-10.jsonl'), [
    JSON.stringify({ kind: 'dialogue', id: 'D-20261210-0001', day: '2026-12-10', round: 1, ts: '2026-12-10T00:00:00.000Z', where: 's1#1-2', sourceHash: 'e10', user: '晚上好，雪风大人\n\n顺带说个正事：这个功能怎么办', assistant: '好' }),
    ''
  ].join('\n'), 'utf8');
  r = run(['backfill', '--day', '2026-12-10', '--time-edge', '--json']);
  let tem = null; try { tem = JSON.parse(r.out); } catch {}
  ok('多行长问候不算 time-edge 高置信', r.code === 0 && tem && tem.timeEdgeMatched === 0 && tem.candidates.length === 0, r.err || r.out);

  // 11) 0.73.4：PTC 嵌套工具名能当工作信号：write → 强；memory_read 不算
  const rsdir = path.join(tmp, 'home', 'sessions', 'session-rawtest');
  fs.mkdirSync(rsdir, { recursive: true });
  const rawEv = [
    { type: 'session', version: 4, id: 'session-rawtest' },
    { type: 'turn/start', seq: 100 },
    { type: 'tool/ptc-dispatch', seq: 110, data: { name: 'write', arguments: { file_path: 'x' } } },
    { type: 'turn/end', seq: 150, data: { reason: { kind: 'completed' } } },
    { type: 'turn/start', seq: 200 },
    { type: 'tool/ptc-dispatch', seq: 210, data: { name: 'memory_read', arguments: {} } },
    { type: 'turn/end', seq: 250, data: { reason: { kind: 'completed' } } },
  ];
  fs.writeFileSync(path.join(rsdir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(rawEv.map((x) => JSON.stringify(x)).join('\n') + '\n')), 'utf8');
  const rr0 = { kind: 'dialogue', day: '2026-12-09', ts: '2026-12-09T01:00:00.000Z', session: 'session-rawtest', where: 'session-rawtest#100-150', sourceHash: 'r1', hash: 'rh1', user: '改一下接口', assistant: '改好了', tools: ['run_code'] };
  const rr1 = { kind: 'dialogue', day: '2026-12-09', ts: '2026-12-09T02:00:00.000Z', session: 'session-rawtest', where: 'session-rawtest#200-250', sourceHash: 'r2', hash: 'rh2', user: '查一下', assistant: '查了', tools: ['run_code'] };
  fs.writeFileSync(path.join(ddir, '2026-12-09.jsonl'), [JSON.stringify({ id: 'D-20261209-0001', round: 1, seqFrom: 100, seqTo: 150, ...rr0 }), JSON.stringify({ id: 'D-20261209-0002', round: 2, seqFrom: 200, seqTo: 250, ...rr1 })].join('\n') + '\n', 'utf8');
  r = run(['backfill', '--day', '2026-12-09', '--tool-signal', '--json']);
  let tsg = null; try { tsg = JSON.parse(r.out); } catch {}
  ok('PTC write 工具是强工作信号，memory_read 不算', r.code === 0 && tsg && tsg.workToolSignalMatched === 1 && tsg.candidates.length === 1 && tsg.candidates[0].dialogueId === 'D-20261209-0001' && tsg.candidates[0].workToolSignal.tools.includes('write') && tsg.candidates[0].suggested?.content?.type === '工作' && tsg.candidates[0].suggested?.review === 'pending', r.err || r.out);
  r = run(['backfill', '--day', '2026-12-09', '--without-tool-signal', '--json']);
  let tsn = null; try { tsn = JSON.parse(r.out); } catch {}
  ok('--without-tool-signal 留下没强信号的轮', r.code === 0 && tsn && tsn.candidates.length === 1 && tsn.candidates[0].dialogueId === 'D-20261209-0002', r.err || r.out);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('timeline CLI：' + pass + ' 项通过' + (fail ? '，' + fail + ' 项失败' : ''));
if (fail) process.exit(1);
