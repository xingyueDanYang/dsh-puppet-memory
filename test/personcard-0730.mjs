// 0.73.0 回归：小狐狸复审 P1-1/P1-2/P2-1/P2-2/P2-3
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-puppet-0730-'));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ['behavior','behavior/diary','deep','deep/workbook','array','state']) fs.mkdirSync(path.join(TMP,d),{recursive:true});
fs.writeFileSync(path.join(TMP,'config.json'), JSON.stringify({enabled:true, backup:{enabled:false}}), 'utf8');
const row = { kind:'relation', ts:'2026-12-19T10:48:48.059Z', keyword:'雪风', meaning:'旧版内容', hash:'h-old', personCard:true, noCue:true, noCueReason:'测试', appearance:'白女仆装', cardName:'雪风', detail:'细', person:'雪风', ledger:{a:1}, voided:true, oldBook:true, oldBookAt:'2026-12-19T01:00:00.000Z', oldBookUntil:'2027-03-19T01:00:00.000Z' };
const fox={kind:'relation',ts:'2026-12-18T10:00:00.000Z',keyword:'小狐狸',meaning:'外部 AI 同事',hash:'h-fox',personCard:true}; fs.writeFileSync(path.join(TMP,'behavior','relations.jsonl'), [row,fox].map(x=>JSON.stringify(x)).join('\n')+'\n', 'utf8');
const diary=[{kind:'turn',ts:'2026-12-18T10:00:00.000Z',user:'旧事',assistant:'普通回答',hash:'d-old'},{kind:'turn',ts:'2026-12-19T10:00:00.000Z',user:'甲'.repeat(400),assistant:'x',hash:'d-new',userFull:'甲'.repeat(450)+'小狐狸来了'}];
fs.writeFileSync(path.join(TMP,'behavior','diary','2026-12.jsonl'), diary.map(x=>JSON.stringify(x)).join('\n')+'\n', 'utf8');
const mod=await import(new URL('../index.js', import.meta.url).href);
let pass=0; const fails=[]; const ok=(n,c,x='')=>{c?pass++:fails.push(n+(x?'（'+x+'）':''));};
const r=mod.writeMemory({layer:'relation',keyword:'雪风',meaning:'新版内容',conflict:'改'});
const rows=fs.readFileSync(path.join(TMP,'behavior','relations.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const after=rows.find(x=>x.keyword==='雪风');
ok('更新后 personCard 保留',after.personCard===true,r);
ok('更新后 noCue/noCueReason 保留',after.noCue===true&&after.noCueReason==='测试',JSON.stringify(after));
ok('更新后 appearance/cardName/detail/person/ledger 保留',after.appearance==='白女仆装'&&after.cardName==='雪风'&&after.detail==='细'&&after.person==='雪风'&&after.ledger&&after.ledger.a===1);
ok('更新后 oldBook* 保留',after.oldBook===true&&after.oldBookAt==='2026-12-19T01:00:00.000Z'&&after.oldBookUntil==='2027-03-19T01:00:00.000Z',JSON.stringify({a:after.oldBook,b:after.oldBookAt,c:after.oldBookUntil}));
ok('更新 personCard 后雪风仍然 noCue 不触发',mod.buildRelationCue('雪风大人在吗')==='',mod.buildRelationCue('雪风大人在吗'));
const p=mod.browseItems('people').items.find(x=>x.title==='小狐狸');
ok('最近提到读取 userFull 后 400 字之外的小狐狸',!!p&&p.profile.lastMention&&p.profile.lastMention.text.includes('小狐狸来了'),JSON.stringify(p&&p.profile.lastMention));
ok('who 用通用标签“用户”',p&&p.profile.lastMention&&p.profile.lastMention.who==='用户',p&&p.profile.lastMention&&p.profile.lastMention.who);
if(fails.length){console.log('通过 '+pass+' 项，失败 '+fails.length+' 项'); for(const f of fails) console.log('  ✗ '+f); process.exit(1);}
console.log('通过 '+pass+' 项，失败 0 项'); console.log('全部通过');