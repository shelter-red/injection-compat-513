// Usage: node scripts/render-group-inferences.mjs public
import {readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {groupInferenceNotice, updateGroupRows} from '../src/poster.js';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id = (a,b) => `${Math.min(a,b)}-${Math.max(a,b)}`;
const start = '<!-- print-group-inferences:start -->';
const end = '<!-- print-group-inferences:end -->';
const pendingTable = /<details><summary>待确认药对和检索结果（\d+ 对）<\/summary><table>([\s\S]*?<tbody>)([\s\S]*?)<\/tbody><\/table><\/details>/;

function descriptions(base, inferences, document) {
  const names = new Map(base.drugs.map(d => [d.seq, d.name]));
  const published = new Set(Array.from(document.matchAll(/<article id="(p\d+-\d+)"/g), m => m[1]));
  const describe = (a,b) => `${a} ${escape(names.get(a))} × ${b} ${escape(names.get(b))}`;
  const articles = inferences.map(p => {
    const pair = id(p.a,p.b);
    if (![5,6].includes(p.legend_id) || p.poster_legend_id !== null || !p.supporting_rows?.length || !p.anchor_pairs?.length || p.source_anchor!==`literature_sources.html#g${pair}`) {
      throw Error(`推定药对 ${pair} 的证据字段不完整`);
    }
    const supports = p.supporting_rows.map(row => {
      const refs = p.anchor_pairs.filter(([a,b]) => a===row || b===row);
      if (!refs.length) throw Error(`第 ${row} 行没有对应的参照药对`);
      const links = refs.map(([a,b]) => {
        const target='p'+id(a,b);
        if (!published.has(target)) throw Error(`药对 ${pair} 缺少参照来源 #${target}`);
        return `<a href="#${target}">${describe(a,b)}</a>`;
      });
      return `<li>清单第 ${row} 行（${escape(names.get(row))}）。同一印刷圆点下的参照药对为 ${links.join('、')}。</li>`;
    });
    return `<article id="g${pair}" data-basis="print_group_inference"><h3>${describe(p.a,p.b)}</h3><b>图例 ${p.legend_id}† · 原图同组推定</b><ul>${supports.join('')}</ul></article>`;
  });
  return `${start}<section id="print-groups"><h2>原图同组推定（${inferences.length} 对）</h2><p>${groupInferenceNotice}</p>${articles.join('')}</section>${end}`;
}

export function renderGroupInferences(base, poster, sources) {
  const inferences = base.pairs.filter(p => p.basis==='print_group_inference').sort((x,y)=>x.a-y.a || x.b-y.b);
  if (!inferences.length) throw Error('base.json 缺少原图同组推定记录');
  const selected = new Set(inferences.map(p => id(p.a,p.b)));
  if (selected.size !== inferences.length) throw Error('原图同组推定药对重复');
  const touched = new Set(base.drugs.filter(d=>d.seq>=198 && Object.keys(d.group_inference??{}).length).map(d=>d.seq));
  // Also refresh rows previously marked even if the new baseline removes a group.
  for (const [,seq,body] of poster.matchAll(/<tr data-seq="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (body.includes('print_group_inference')) touched.add(+seq);
  }
  let result = updateGroupRows(poster,base.drugs,touched);
  const legendMarker = '<!-- print-group-key -->';
  const key = `${legendMarker}<p class="group-inference-key"><b>† 原图同组推定。</b>按同一印刷圆点及参照药对推断。<a href="literature_sources.html#print-groups">推定依据</a></p><!-- /print-group-key -->`;
  if (result.includes(legendMarker)) result=result.replace(/<!-- print-group-key -->[\s\S]*?<!-- \/print-group-key -->/,()=>key);
  else {
    const opening='<section class="guide one">';
    if (!result.includes(opening)) throw Error('找不到海报图例区');
    result=result.replace(/(<section class="guide one">[\s\S]*?)(<p>9　|<\/section>)/,(_,guide,following)=>guide+key+following);
  }
  if (!result.includes(legendMarker)) throw Error('无法插入海报同组推定图例');
  const actualLinks=new Set(Array.from(result.matchAll(/href="literature_sources\.html#g(\d+-\d+)"/g),m=>m[1]));
  if (actualLinks.size!==selected.size || [...selected].some(k=>!actualLinks.has(k))) throw Error('左清单的 † 链接与推定药对不一致');

  const old = sources.indexOf(start);
  if (old !== -1) {
    const stop = sources.indexOf(end,old);
    if (stop === -1) throw Error('旧推定证据章节不完整');
    sources = sources.slice(0,old)+sources.slice(stop+end.length);
  }
  if (!pendingTable.test(sources)) throw Error('找不到待确认药对表');
  const groupSection = descriptions(base,inferences,sources);
  sources = sources.replace(pendingTable,(_,head,body)=>{
    let count=0;
    const filtered=body.replace(/<tr><td>(\d+) [\s\S]*?<\/td><td>(\d+) [\s\S]*?<\/tr>/g,(row,a,b)=>{
      if (selected.has(id(+a,+b))) return '';
      count++;
      return row;
    });
    return `${groupSection}<details><summary>待确认药对和检索结果（${count} 对）</summary><table>${head}${filtered}</tbody></table></details>`;
  });
  return {poster:result,sources,count:inferences.length};
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const folder=process.argv[2];
  if (!folder) throw Error('Usage: node scripts/render-group-inferences.mjs PUBLIC_DIRECTORY');
  const files=['base.json','injection_compat.html','literature_sources.html'].map(name=>join(folder,name));
  const [base,poster,sources]=await Promise.all(files.map(path=>readFile(path,'utf8')));
  const next=renderGroupInferences(JSON.parse(base),poster,sources);
  if (poster!==next.poster) await writeFile(files[1],next.poster);
  if (sources!==next.sources) await writeFile(files[2],next.sources);
  console.log(`原图同组推定 ${next.count} 对，海报编号与证据锚点一致。`);
}
