import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mergedData } from '../src/poster.js';
import { correctPage } from '../src/ui.js';

const base = JSON.parse(await readFile(new URL('../public/base.json', import.meta.url)));
const pairKey = (a,b) => `${Math.min(a,b)}:${Math.max(a,b)}`;
test('同组推定限于已审清单，每个参照都有直接文献依据', () => {
  const inferred = base.pairs.filter(p => p.basis === 'print_group_inference');
  const anchors = new Map(base.pairs.filter(p=>p.basis==='literature').map(p=>[pairKey(p.a,p.b),p]));
  assert.equal(inferred.length,283);
  assert.equal(inferred.filter(p=>p.legend_id===5).length,271);
  assert.equal(inferred.filter(p=>p.legend_id===6).length,12);
  assert.equal(base.pairs.filter(p=>p.color==='dark_pending').length,1609);
  assert.equal(Object.keys(base.drugs[270].group_inference).length,26);
  assert.deepEqual(base.drugs[313].declared.dark_pending,[77,121,122,319,370]);
  for (const p of inferred) {
    assert(p.b>=198 && p.poster_legend_id===null && p.anchor_pairs.length>0);
    for (const [a,b] of p.anchor_pairs) {
      assert(p.supporting_rows.includes(a) || p.supporting_rows.includes(b));
      assert.equal(anchors.get(pairKey(a,b))?.legend_id,p.legend_id);
    }
  }
  for (const [a,b] of [[281,351],[292,304],[295,304],[295,351],[298,304],[298,351],[314,319],[314,370]]) {
    assert(base.pairs.some(p=>p.a===a && p.b===b && p.color==='dark_pending'));
  }
});
test('纠错表单显示同组推定，社区修订生效时显示新来源', () => {
  assert.match(correctPage(base,'',{a:15,b:271}), /5 · 不宜配伍（毒性增加）（据原图同一印刷标记推定）/);
  const edited=mergedData(base,[{id:123,kind:'pair',a:15,b:271,legend_id:6}]);
  const output=correctPage(edited,'',{a:15,b:271}).match(/<output id="current-pair"[^>]*>(.*?)<\/output>/s)[1];
  assert.match(output,/6 · 慎重配伍/);
  assert.doesNotMatch(output,/同组|推定/);
});
