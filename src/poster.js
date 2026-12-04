import { gridSvg, matrixCenter, removePackedDots } from './matrix-svg.js';

// Revision overlays operate on a fresh data object for every materialization.
const key = (a,b) => `${Math.min(a,b)}:${Math.max(a,b)}`;
function clearPartner(groups, partner) {
  for (const [color, list] of Object.entries(groups)) {
    if (!list.includes(partner)) continue;
    groups[color] = list.filter(value => value !== partner);
    if (!groups[color].length) delete groups[color];
  }
}
function setPartner(groups, partner, color) {
  clearPartner(groups, partner);
  if (!color) return;
  (groups[color] ??= []).push(partner);
  groups[color].sort((a,b) => a-b);
}
export function mergedData(base, activeRows) {
  const data = structuredClone(base);
  const pairChanges = new Map();
  for (const revision of activeRows) {
    if (revision.kind === 'clinical') {
      const table = data.clinical.tables[revision.table-1];
      table.items[revision.column-1][revision.field] = revision.value;
      table.title = `${table.items[0].name} … ${table.items.at(-1).name}`;
      continue;
    }
    const a = Math.min(revision.a,revision.b), b = Math.max(revision.a,revision.b);
    const legend = data.legend.find(entry => entry.id === revision.legend_id);
    const color = legend.id === 8 ? null : legend.color;
    const da = data.drugs[a-1], db = data.drugs[b-1];
    if (da.group_inference) delete da.group_inference[b];
    if (db.group_inference) delete db.group_inference[a];
    setPartner(da.compat,b,color); setPartner(db.compat,a,color);
    // If the printed list included the pair on both sides, update both.
    const owns = (d,n) => Object.values(d.declared).some(values=>values.includes(n));
    const inA = owns(da,b), inB = owns(db,a);
    if (inA) setPartner(da.declared,b,color);
    if (inB || !inA) setPartner(db.declared,a,color);
    pairChanges.set(key(a,b),color ? {a,b,color,legend_id:legend.id,label:legend.name,basis:'community',revision_id:revision.id} : null);
  }
  data.pairs = data.pairs.filter(p => !pairChanges.has(key(p.a,p.b)));
  for (const pair of pairChanges.values()) if (pair) data.pairs.push(pair);
  data.pairs.sort((x,y)=>x.a-y.a || x.b-y.b || x.color.localeCompare(y.color));
  data.by_color = {};
  for (const {a,b,color} of data.pairs) (data.by_color[color] ??= []).push({a,b});
  data.stats.pairs = data.meta.pair_count = data.pairs.length;
  const matrix = data.pairs.filter(p=>p.b<=197);
  data.meta.matrix_dots = data.stats.matrix_dots = matrix.length;
  data.stats.matrix_rows = new Set(matrix.map(p=>p.b)).size;
  data.applied_revisions = activeRows.map(r => ({...r}));
  return data;
}
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function quantities(s) {
  return String(s??'').split(/((?:pH\s*)?\d+(?:\.\d+)?(?:\s*[~～–−-]\s*\d+(?:\.\d+)?)?\s*(?:万\s*)?(?:mg|mcg|μg|µg|ug|kg|g|mL|ml|L|IU|U|mmol|%|％|毫升|毫克|微克|单位)(?:\s*\/\s*(?:kg|ml|mL|min|h|支|次|日))*)/gi).map((x,i)=>i%2?`<span class="qty">${esc(x)}</span>`:esc(x)).join('');
}
function sequenceText(values) {
  const spans=[];
  for (let i=0;i<values.length;i++) {
    const start=values[i]; let end=start;
    while(i+1<values.length && values[i+1]===end+1) end=values[++i];
    spans.push(end>start+1 ? `${start}–${end}` : end===start?String(start):`${start},<wbr>${end}`);
  }
  return spans.join(',<wbr>');
}
export const groupInferenceNotice = '† 原图同组推定。按同一印刷圆点与参照药对推断图例编号。临床联合用药、同袋混合及共管输注需另行核实。';

export function groupMarkup(drug) {
  const result=[];
  for (const color of ['green','red','blue','purple','black','gray','dark_pending','yellow']) {
    const values=drug.declared[color] ?? [];
    const legend=color==='black'?5:color==='gray'?6:null;
    const inferred=[], ordinary=[];
    for (const v of values) {
      if (legend && drug.group_inference?.[v]===legend) inferred.push(v);
      else ordinary.push(v);
    }
    const dot='<i class="pt-dot" aria-hidden="true"></i>';
    if (ordinary.length) {
      const cls=color==='dark_pending'?' dark-pending':'';
      result.push(`<span class="pt-group${cls}" data-color="${color}">${dot}${sequenceText(ordinary)}</span><wbr>`);
    }
    if (inferred.length) {
      const title=`图例 ${legend}† · 原图同组推定`;
      const links=inferred.map(v=>{
        const a=Math.min(drug.seq,v), b=Math.max(drug.seq,v);
        return `<a href="literature_sources.html#g${a}-${b}" title="${title}（${a} × ${b}），查看推断依据" style="color:inherit">${v}</a>`;
      });
      result.push(`<span class="pt-group" data-color="${color}" data-basis="print_group_inference" title="${title}">${dot}<sup>†</sup>${links.join(',<wbr>')}</span><wbr>`);
    }
  }
  return result.join('');
}

export function updateGroupRows(page, drugs, touched) {
  if (!touched.size) return page;
  return page.replace(/<tr data-seq="(\d+)"[^>]*>[\s\S]*?<\/tr>/g,(tr,n)=>{
    if (!touched.has(+n)) return tr;
    return tr.replace(/(<div class="pt-line">)[\s\S]*?<\/div>/,(_,start)=>start+groupMarkup(drugs[n-1])+'</div>');
  });
}
function matrixMark(r,data) {
  if (r.legend_id===8) return '';
  const a=Math.min(r.a,r.b), b=Math.max(r.a,r.b), center=matrixCenter(b,a), x=Number(center.x), y=Number(center.y);
  const l=data.legend.find(e=>e.id===r.legend_id); const attrs=`data-r="${b}" data-c="${a}" data-color="${l.color}" data-legend="${l.id}" data-community="${r.id}"`;
  const title=`<title>社区修订 #${r.id} · ${esc(l.name)}</title>`;
  if(l.id===5) return `<path ${attrs} d="M${x} ${y-2.55}l2.55 2.55 -2.55 2.55 -2.55 -2.55Z" fill="${l.display_hex}">${title}</path>`;
  if(l.id===6) return `<circle ${attrs} cx="${x}" cy="${y}" r="1.75" fill="none" stroke="${l.display_hex}" stroke-width="1.05">${title}</circle>`;
  return `<circle ${attrs} cx="${x}" cy="${y}" r="2.14" fill="${l.display_hex}">${title}</circle>`;
}
function updateClinical(table, block, revisions, data) {
  if(!revisions.some(r=>r.table===table))return block;
  return block.replace(/<tr data-field="(\w+)"[^>]*>[\s\S]*?<\/tr>/g,(tr,field)=>tr.replace(/(<td data-column="(\d+)"[^>]*>)([\s\S]*?)(<\/td>)/g,(td,open,c,inside,close)=>{
    const changes=revisions.filter(r=>r.table===table && r.column===+c && (r.field===field || field==='head' && ['name','spec'].includes(r.field)));
    if(!changes.length)return td;
    const item=data.clinical.tables[table-1].items[c-1];
    const contents=field==='head'?`<span>${quantities(item.name)}</span><span class="pt-spec">${quantities(item.spec)}</span>`:`<span>${quantities(item[field])}</span>`;
    return open + inside.replace(/(<div class="pt-cell[^>]*>)[\s\S]*?<\/div>/,(_,start)=>`${start}${contents}</div>`) + close;
  }));
}
export async function renderPoster(response,data,activeRows,{snapshotOrigin} = {}) {
  if(!response.ok) throw Error('海报模板读取失败');
  let page=await response.text();
  const actions = '<nav aria-label="网站导航"><a href="/correct">提交纠错</a><a href="/history">修订历史</a><a href="/export.json" download>导出 JSON</a><a href="/export.html" download>导出 HTML</a></nav>';
  page = page.replace('<!--poster-actions-->',snapshotOrigin ? '' : actions)
    .replace('</style>', '.qty{white-space:nowrap}</style>');
  if(activeRows.length) {
    const pairs=activeRows.filter(r=>r.kind==='pair');
    const touched=new Set(pairs.flatMap(r=>[r.a,r.b]).filter(v=>v>197));
    const lower=pairs.filter(r=>Math.max(r.a,r.b)<=197);
    const keys=new Set(lower.map(r=>key(r.a,r.b)));
    if(keys.size) {
      page=page.replace(gridSvg, svg=>removePackedDots(svg,lower));
      const sources = new Map();
      page=page.replace(/(?:<a href="(literature_sources\.html#p\d+-\d+)"><title>[^<]*<\/title>)?<(circle|path) data-r="(\d+)" data-c="(\d+)"[^>]*\/>(?:<\/a>)?/g,(tag,url,shape,b,a)=>{
        const id=key(+a,+b);
        if(!keys.has(id))return tag;
        if(url)sources.set(id,url);
        return '';
      });
      const replacements=lower.map(r=>{
        const glyph=matrixMark(r,data), url=sources.get(key(r.a,r.b));
        if(!url)return glyph;
        // A source link continues to identify the original evidence, including
        // when the revision makes the cell blank. The blank hit area has no ink.
        const {x,y}=matrixCenter(Math.max(r.a,r.b),Math.min(r.a,r.b));
        const hit=`<rect x="${(Number(x)-2.14).toFixed(2)}" y="${(Number(y)-2.14).toFixed(2)}" width="4.28" height="4.28" fill="transparent"/>`;
        return `<a href="${url}"><title>原始文献 · 当前为社区修订 #${r.id}</title>${glyph || hit}</a>`;
      });
      page=page.replace('<g id="matrix-column-axis">', replacements.join('')+'<g id="matrix-column-axis">');
    }
    page=updateGroupRows(page,data.drugs,touched);
    const clinical=activeRows.filter(r=>r.kind==='clinical');
    if(clinical.length)page=page.replace(/<table class="pt-table pt-clin" data-table="(\d+)"[^>]*>[\s\S]*?<\/table>/g,(block,t)=>updateClinical(+t,block,clinical,data));
  }
  const headers = {'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff'};
  if (snapshotOrigin) {
    const sourcesUrl = esc(new URL('/literature_sources.html', snapshotOrigin).href);
    page = page.replaceAll('href="literature_sources.html', () => `href="${sourcesUrl}`)
      .replace('</head>', '<meta name="poster-export" content="merged-html-v1"></head>');
    headers['Content-Disposition'] = 'attachment; filename="injection_compat.html"';
    headers['X-Poster-Export'] = 'merged-html-v1';
  }
  return new Response(page,{headers});
}
