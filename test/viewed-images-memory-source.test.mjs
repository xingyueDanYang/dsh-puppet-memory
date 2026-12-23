// 2026-12-23：图片页自动加入木偶记忆已有的图片资产（不再只看本会话）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { readMemoryImages, createProvenanceHandler, VIEWED_IMAGES_PROVENANCE_API } from '../viewed-images/lib/provenance-api.js'

const A='a'.repeat(64), B='b'.repeat(64), C='c'.repeat(64)
function root() {
  const r=fs.mkdtempSync(path.join(os.tmpdir(),'viewed-images-mem-'));
  fs.mkdirSync(path.join(r,'assets'),{recursive:true}); fs.mkdirSync(path.join(r,'behavior'),{recursive:true});
  fs.writeFileSync(path.join(r,'assets','a.png'),Buffer.from('PNGDATA'));
  fs.writeFileSync(path.join(r,'assets','b.jpg'),Buffer.from('JPGDATA'));
  fs.writeFileSync(path.join(r,'assets','c.mp3'),Buffer.from('MP3DATA'));
  fs.writeFileSync(path.join(r,'assets','index.json'),JSON.stringify({images:{
    'a.png':{name:'A 图.png',sha256:A,bytes:7,addedAt:'2026-12-20T00:00:00.000Z'},
    'b.jpg':{name:'B 图.jpg',sha256:B,bytes:7,addedAt:'2026-12-21T00:00:00.000Z'},
    'c.mp3':{name:'c.mp3',sha256:C,type:'audio'},
    'missing.png':{name:'missing.png',sha256:'d'.repeat(64)},
  }}));
  fs.writeFileSync(path.join(r,'behavior','sources.jsonl'),JSON.stringify({asset:'a.png',author:'丹阳',type:'image'})+'\n');
  return r
}

test('readMemoryImages lists only actual image files from assets/index.json, newest first, audio excluded', () => {
  const r=root(); const items=readMemoryImages(r);
  assert.deepEqual(items.map(x=>x.name), ['B 图.jpg','A 图.png']);
  assert.equal(items[0].sha256,B); assert.equal(items[0].bytes,7);
  assert.equal(items[0].time,Date.parse('2026-12-21T00:00:00.000Z'));
})

test('API returns memoryImages and serves the older asset bytes by sha (loopback)', async () => {
  const r=root(); const server=http.createServer(createProvenanceHandler({memoryDir:r}));
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok)); const base='http://127.0.0.1:'+server.address().port+VIEWED_IMAGES_PROVENANCE_API;
  try {
    let res=await fetch(base); let body=await res.json();
    assert.equal(res.status,200); assert.equal(body.memoryImages.length,2); assert.equal(body.memoryImages[1].name,'A 图.png');
    assert.ok(body.provenance[A][0].tag.includes('丹阳'));
    res=await fetch(base+'?image='+A); assert.equal(res.status,200); assert.equal(res.headers.get('content-type'),'image/png'); assert.equal(await res.text(),'PNGDATA');
    res=await fetch(base+'?image='+B); assert.equal(res.status,200); assert.equal(res.headers.get('content-type'),'image/jpeg');
    res=await fetch(base+'?image='+C); assert.equal(res.status,404);
    res=await fetch(base+'?image='+'z'.repeat(64)); assert.equal(res.status,400);
  } finally { await new Promise(ok=>server.close(ok)); }
})
