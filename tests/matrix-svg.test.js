import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compactMatrix} from '../scripts/compact-matrix.mjs';
import {mergedData,renderPoster} from '../src/poster.js';
import {gridSvg} from '../src/matrix-svg.js';

const html=await readFile(new URL('../public/injection_compat.html',import.meta.url),'utf8');
const base=JSON.parse(await readFile(new URL('../public/base.json',import.meta.url),'utf8'));
const packed=compactMatrix(html);
function allMarks(page) {
  const svg=page.match(gridSvg)[0];
  const marks = new Map();
  function add(row,col,ink) {
    const id=`${row},${col}`;
    assert.ok(!marks.has(id),`duplicate mark ${id}`);
    marks.set(id,ink);
  }
  for(const band of svg.matchAll(/<path data-dot-band="(\d+)" data-ink="([a-z_]+)"[^>]* d="([^"]+)"\/>/g)) {
    for(const match of band[3].matchAll(/M([\d.]+) ([\d.]+)h0/g)) {
      const r=Math.round(Number(match[2])/7.16+.5), c=Math.round((Number(match[1])-10)/6.14+.5);
      assert.equal(Math.floor((r-1)/16),Number(band[1]));
      add(r,c,band[2]);
    }
  }
  for(const glyph of svg.matchAll(/<(?:circle|path) data-r="(\d+)" data-c="(\d+)" data-color="([a-z_]+)"/g)) add(+glyph[1],+glyph[2],glyph[3]);
  return marks;
}
function expected(data) {
  return new Map(data.pairs.filter(p=>p.b<=197).map(p=>[`${p.b},${p.a}`,p.color]));
}
function linkIds(page) {
  return Array.from(page.match(gridSvg)[0].matchAll(/<a href="(?:https:\/\/site.example\/)?literature_sources\.html#p(\d+)-(\d+)"/g),m=>`${m[1]}-${m[2]}`).sort();
}
test('每格颜色与合并数据一致，独立证据链接完整，重复压缩字节一致',()=>{
  assert.equal(compactMatrix(packed),packed);
  assert.deepEqual(allMarks(packed),expected(base));
  assert.deepEqual(linkIds(packed),base.pairs.filter(p=>p.b<=197 && p.source_anchor).map(p=>`${p.a}-${p.b}`).sort());
  assert.ok((packed.match(gridSvg)[0].match(/<[a-z]+\b/g)||[]).length < 1700);
});

test('修订替换与清除已合并点、证据点并填充空格，在线及导出均无重影',async()=>{
  const lower=base.pairs.filter(p=>p.b<=197), plain=lower.filter(p=>!p.source_anchor), linked=lower.filter(p=>p.source_anchor);
  const marks=expected(base); let empty;
  for(let b=2;b<=197 && !empty;b++)for(let a=1;a<b;a++)if(!marks.has(`${b},${a}`)){empty={a,b};break;}
  const targets=[plain[0],plain[1],linked[0],linked[1],empty];
  const revisions=targets.map(({a,b},i)=>({kind:'pair',a,b,legend_id:[5,8,6,8,1][i],id:900+i}));
  const data=mergedData(base,revisions);
  for(const opts of [{},{snapshotOrigin:'https://site.example'}]) {
    const page=await (await renderPoster(new Response(packed),data,revisions,opts)).text();
    assert.deepEqual(allMarks(page),expected(data));
    assert.deepEqual(linkIds(page),linkIds(packed));
    for(const i of [0,2,4])assert.ok(page.includes(`data-community="${900+i}"`));
    for(const i of [1,3])assert.ok(!page.includes(`data-community="${900+i}"`));
  }
});
