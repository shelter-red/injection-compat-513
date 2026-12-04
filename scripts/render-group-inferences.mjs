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
  const review314 = `<section id="row314"><h3>第 314 号 · 己酮可可碱 5%</h3><p>原件同一深色圆点后的五个编号依次为 77、121、122、319、370。此前 319 行和 370 行的反向推定给出不同图例，现将原件保留为一组，色号待辨。</p><ul>
<li>77 西咪替丁。10 名健康受试者的口服缓释片交叉试验显示，合用时己酮可可碱稳态暴露量平均增加 26.2%。<a href="https://pubmed.ncbi.nlm.nih.gov/3216031/">人体药代研究</a></li>
<li>121 氨茶碱、319 茶碱葡萄糖。西班牙药监局收载的己酮可可碱静脉制剂说明书指出，合用茶碱（碱或盐）时，部分患者茶碱浓度可能升高，不良反应可能增加。证据对应茶碱成分。<a href="https://cima.aemps.es/cima/dochtml/ft/54426/FT_54426.html">Hemovás 说明书第 4.5 节</a></li>
<li>122 二羟丙茶碱。该药为茶碱衍生物，本次未查到足以确定该药对原印图例的直接证据。</li>
<li>370 华法林钠。国家药监局关于己酮可可碱注射剂的修订要求提示，与口服维生素 K 拮抗剂合用时监测出血风险和 INR。西班牙说明书同样记载了抗凝作用增强的报告。<a href="https://www.nmpa.gov.cn/xxgk/ggtg/ypggtg/ypshmshxdgg/20221018092005152.html">国家药监局 2022 年第 85 号公告</a></li></ul><p>西班牙制剂为 20 mg/mL，海报标为 5%。该制剂说明书第 6.2 节限定可混合的介质，未收载这五个药对的同袋或 Y 型管相容性结论。</p></section>`;
  return `${start}${review314}<section id="print-groups"><h2>原图同组推定（${inferences.length} 对）</h2><p>${groupInferenceNotice}</p>${articles.join('')}</section>${end}`;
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
