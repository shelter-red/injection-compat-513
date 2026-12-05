import {pairOffset, pairDescription} from '../public/current-pair.js';
// Server-rendered correction and voting pages. All controls use native forms.
const FIELD_NAMES = Object.freeze({name:'药名', spec:'规格', ph:'pH', effect:'功能主治', usage:'用法用量', adverse:'不良反应', caution:'注意事项'});
const REMARK_LIMIT = 500;
const VALUE_LIMIT = 2000;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const positive = (value, fallback) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const requiredChoice = '<option value="" selected disabled>请选择</option>';

// Prevent breaks inside printed quantities while keeping the underlying text intact.
const quantity = /(?:pH\s*)?\d+(?:[.,]\d+)?(?:\s*[~～–—-]\s*\d+(?:[.,]\d+)?)?\s*(?:万\s*[Uu]|[μµu]g|mcg|mg|kg|g|mmol|mol|mEq|mL|ml|IU|[Uu]|%|％)(?:\s*[/／]\s*(?:kg|min|小时|日|天|mL|ml|L|l|支|瓶|次|片|袋))*/gi;
function textWithUnits(value) {
  const text = String(value ?? '');
  let result = '', cursor = 0;
  for (const match of text.matchAll(quantity)) {
    result += escape(text.slice(cursor, match.index)) + `<span class="unit">${escape(match[0])}</span>`;
    cursor = match.index + match[0].length;
  }
  return result + escape(text.slice(cursor));
}
function drugLabel(drug) {
  return [drug.seq, drug.name, drug.spec, drug.ph && `pH${drug.ph}`].filter(v=>v != null && v !== '').join(' · ');
}

const css = `
:root{color-scheme:light;--paper:#fffdf7;--ink:#202722;--muted:#536359;--green:#176345;--edge:#c9d1c8;--purple:#733675;--alert:#a51c38;font:16px/1.55 "Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif;color:var(--ink);background:#f4f1e7}*{box-sizing:border-box}body{margin:0}a{color:var(--green);text-underline-offset:.22em}header{border-top:.5rem solid var(--green);border-bottom:1px solid var(--edge);background:var(--paper)}.head,main{max-width:72rem;margin:auto;padding:1rem clamp(1rem,3vw,2rem)}.head{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap}.brand{font:700 1.22rem/1.3 "Noto Serif CJK SC",serif;color:var(--purple)}nav,.actions,.vote,.pages{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}nav a{padding:.3rem .6rem}nav a[aria-current]{background:#e1eee4;border-radius:.25rem;font-weight:bold}h1,h2,p{margin:0}h1{font:700 clamp(1.8rem,4vw,2.55rem)/1.25 "Noto Serif CJK SC",serif;color:var(--purple);margin:1rem 0 .6rem}h2{font-size:1.1rem;margin-bottom:1rem}.sub,.meta,small{color:var(--muted)}.sub{margin-bottom:1.25rem}.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;align-items:start}.card,article,.empty{border:1px solid var(--edge);border-radius:.5rem;background:var(--paper);padding:clamp(1rem,2vw,1.55rem)}.card{border-top:4px solid var(--green)}.card.clinical{border-top-color:var(--purple)}.field,.wrap{margin:0 0 1rem;min-width:0}label,.lbl{font-weight:650}.field>label,.lbl{display:block;margin:0 0 .35rem}.field select,.field textarea{display:block;width:100%;min-width:0;padding:.55rem .65rem;border:1px solid #a6b3aa;border-radius:.32rem;background:#fff;color:inherit;font:inherit}.field textarea{min-height:5.5rem;resize:vertical}.req{color:var(--alert)}.wrap{max-width:560px}.lbl{display:flex;gap:.35rem;align-items:baseline;font-size:15px}.opt{font-size:12px;font-weight:400;color:var(--muted);margin-inline-start:auto}.box{padding:12px 14px 10px;border:1px solid var(--edge);border-radius:13px;background:#f8f9f3}.box:focus-within{border-color:var(--green);box-shadow:0 0 0 3px #17634528}.box textarea{display:block;width:100%;border:0;background:transparent;color:var(--ink);font-family:inherit;font-size:15px;line-height:23px;outline:0;min-height:6rem;max-height:340px;field-sizing:content;resize:vertical}.foot{font-size:12px;line-height:16px;margin-top:8px;color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}.unit,time,.num{white-space:nowrap;font-variant-numeric:tabular-nums}button,.pages a{border:1px solid #bac6bc;background:#f4f6ef;color:var(--green);border-radius:.35rem;font:inherit;padding:.4rem .75rem;cursor:pointer}.submit{background:var(--green);border-color:var(--green);color:white;font-weight:bold;padding:.55rem 1rem}:focus-visible{outline:3px solid #0b6c80;outline-offset:2px}article{margin:.7rem 0}.meta{display:flex;align-items:center;flex-wrap:wrap;gap:.35rem .8rem;font-size:.88rem;margin-bottom:.5rem}.badge{background:#ebebdf;color:#4a514d;padding:.06rem .5rem;border-radius:.25rem}.active{background:#dcefe2;color:#195536}article h2{margin:.25rem 0 .55rem;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:max-content 1fr;gap:.22rem .8rem;margin:.4rem 0 1rem}dt{color:var(--muted)}dd{margin:0;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere}.error{border-left:4px solid var(--alert);background:#fff0f1;margin:1rem 0;padding:.6rem .9rem;overflow-wrap:anywhere}.pages{margin:1rem 0 2rem}.pages a{text-decoration:none}.unit{display:inline-block}@media(max-width:780px){.cards{grid-template-columns:1fr}.head{align-items:flex-start}.head nav{gap:.1rem}.head nav a{padding:.25rem .4rem}}@media(max-height:420px){.box{padding:6px 7px 5px;border-radius:9px}.box textarea{min-height:40px;max-height:78px}.foot{margin-top:4px}}`;

function page(title, path, body) {
  const links = [['/', '海报'], ['/correct', '提交纠错'], ['/history', '投票历史'], ['/export.json', '导出 JSON'], ['/export.html', '导出 HTML']];
  const nav = links.map(([url, label])=>`<a href="${url}"${url===path?' aria-current="page"':''}>${label}</a>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · 注射剂配伍检索表</title><style>${css}
.cascade{position:relative}.cascade>summary,.cascade-branch>summary{cursor:pointer;padding:.55rem .7rem}.cascade>summary{border:1px solid #a6b3aa;border-radius:.32rem;background:white}.cascade-panel{position:absolute;z-index:5;left:0;right:0;top:calc(100% + .2rem);background:white;max-height:19rem;overflow:auto;border:1px solid #a6b3aa;border-radius:.4rem;box-shadow:0 .35rem .9rem #162c2426;overscroll-behavior:contain}.cascade-branch[open]>summary{position:sticky;top:0;background:#eef3ee;color:#17583e;font-weight:650}.cascade-options a{display:block;padding:.5rem 1rem .5rem 2rem;text-decoration:none}.cascade-options a:hover,.cascade-options a:focus-visible,.cascade-options a[aria-current]{background:#e5f1e9}.cascade summary:focus-visible{outline:2px solid #176345;outline-offset:-2px}</style></head><body><header><div class="head"><span class="brand">注射剂配伍检索表</span><nav aria-label="站点导航">${nav}</nav></div></header><main><h1>${escape(title)}</h1>${body}</main></body></html>`;
}
function selectField(id, name, label, options, selected=false) {
  return `<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${name}" required>${selected ? requiredChoice.replace(' selected','') : requiredChoice}${options}</select></div>`;
}
function remark(prefix) {
  return `<div class="wrap"><label class="lbl" for="${prefix}-remark">纠错依据 <span class="req">*</span><span class="opt">必填</span></label><div class="box"><textarea id="${prefix}-remark" name="remark" required maxlength="${REMARK_LIMIT}" rows="3" aria-describedby="${prefix}-limit" placeholder="请写明海报位置、说明书出处或可复核的资料。"></textarea><div class="foot" id="${prefix}-limit">请填写非空白的依据，最多 ${REMARK_LIMIT} 字</div></div></div>`;
}
// Encode only pair marks into the page. The authoritative data.pairs comes
// from the same mergedData materialization as the JSON export and poster.
function currentPairs(data) {
  const max = Math.max(...data.drugs.map(d=>d.seq));
  const bytes = new Uint8Array(max*(max-1)/2);
  for (const {a,b,color,legend_id:id} of data.pairs) {
    const bit = color==='dark_pending' ? 128 : id>=1 && id<=7 ? 1<<(id-1) : 0;
    bytes[pairOffset(a,b)] |= bit;
  }
  const chunks = [];
  for (let i=0; i<bytes.length; i+=4096) chunks.push(String.fromCharCode(...bytes.subarray(i,i+4096)));
  return {bytes, packed:btoa(chunks.join(''))};
}
export function correctPage(base, error='', selected={}) {
  const picked = key=>base.drugs.find(d=>String(d.seq)===String(selected[key]));
  const a=picked('a'), b=picked('b');
  const valid=Boolean(a && b && a.seq!==b.seq);
  const drugs = chosen=>base.drugs.map(d=>`<option value="${escape(d.seq)}"${d===chosen?' selected':''}>${escape(drugLabel(d))}</option>`).join('');
  const {bytes,packed}=currentPairs(base);
  const inferredOffsets=base.pairs.filter(p=>p.basis==='print_group_inference').map(p=>pairOffset(p.a,p.b));
  const labels=Object.fromEntries(base.legend.map(l=>[l.id,l.name]));
  const current=valid ? pairDescription(bytes[pairOffset(a.seq,b.seq)],labels,inferredOffsets.includes(pairOffset(a.seq,b.seq))) : a && b ? '请选择两种不同的药品。' : '请选择两种药品。';
  const legends = base.legend.filter(l=>Number(l.id)>=1 && Number(l.id)<=8).map(l=>`<option value="${escape(l.id)}">${escape(l.id)} · ${escape(l.name)}</option>`).join('');
  const tables = base.clinical.tables;
  const table = tables.find(t=>String(t.index)===String(selected.table));
  const column = table && /^[1-9]\d*$/.test(selected.column) ? Number(selected.column) : 0;
  const item = table?.items[column-1];
  const field = Object.hasOwn(FIELD_NAMES,selected.field) ? selected.field : 'name';
  const branches = tables.map(t=>{
    const options=t.items.map((drug,i)=>{
      const n=i+1, path=`/correct?table=${t.index}&amp;column=${n}&amp;field=${field}#clinical-picker`;
      return `<a href="${path}" data-table="${t.index}" data-column="${n}">${n}. ${escape(drug.name)}${drug.spec?' · '+escape(drug.spec):''}</a>`;
    }).join('');
    return `<details name="clinical-tables" class="cascade-branch"><summary>第 ${t.index} 表（${t.items.length} 列）</summary><div class="cascade-options">${options}</div></details>`;
  }).join('');
  const pickedPath=item?`第 ${table.index} 表 / 第 ${column} 列 · ${escape(item.name)}`:'请选择表和药品列';
  const fields = Object.entries(FIELD_NAMES).map(([key,name])=>`<option value="${key}"${key===field?' selected':''}>${name}</option>`).join('');
  const content = item ? selected.draft ?? item[field] ?? '' : '';
  const target = item ? `第 ${table.index} 表 · 第 ${column} 列 · ${escape(item.name)} · ${FIELD_NAMES[field]}` : '';
  const message = error ? `<p class="error" role="alert">${escape(error)}</p>` : '';
  const pairForm = `<section class="card"><h2>配伍关系</h2><form id="pair-query" method="get" action="/correct">${selectField('pair-a','a','第一种药品',drugs(a),a)}${selectField('pair-b','b','第二种药品',drugs(b),b)}<button type="submit">查询当前图例</button></form>
    <p class="field" style="margin-top:1rem"><strong>当前已生效的图例</strong><br><output id="current-pair" for="pair-a pair-b" aria-live="polite" data-index="${packed}" data-inferred="${inferredOffsets.join(',')}" data-labels="${escape(JSON.stringify(labels))}">${escape(current)}</output></p>
    <form id="pair-revision" method="post" action="/revisions"><input type="hidden" name="kind" value="pair"><input type="hidden" name="a" value="${valid?a.seq:''}"><input type="hidden" name="b" value="${valid?b.seq:''}"><div class="meta" id="pair-target">${valid?escape(drugLabel(a)+' × '+drugLabel(b)):''}</div>${selectField('pair-legend','legend_id','修订后的图例',legends)}${remark('pair')}<button name="save-pair" class="submit" type="submit"${valid?'':' disabled'}>提交配伍纠错</button></form></section>`;
  const clinicalForm = `<section class="card clinical"><h2>临床应用表</h2>
    <form id="clinical-query" method="get" action="/correct" data-tables="${escape(JSON.stringify(tables))}">
      <input type="hidden" name="table" value="${table?.index ?? ''}"><input type="hidden" name="column" value="${item?column:''}">
      <div class="field"><label id="clinical-picker-label">药品所在表列</label><details id="clinical-picker" class="cascade"><summary aria-labelledby="clinical-picker-label clinical-path"><span id="clinical-path">${pickedPath}</span></summary><div class="cascade-panel">${branches}</div></details></div>
      <div class="field"><label for="clinical-field">修订字段</label><select id="clinical-field" name="field">${fields}</select></div>
      <button type="submit">加载当前选择</button>
    </form>
    <form id="clinical-editor" method="post" action="/revisions"><input type="hidden" name="kind" value="clinical"><input type="hidden" name="table" value="${table?.index ?? ''}"><input type="hidden" name="column" value="${item?column:''}"><input type="hidden" name="field" value="${field}">
      <p id="clinical-target" class="meta" aria-live="polite">${target}</p>
      <div class="field"><label for="clinical-value">修订后的完整内容</label><textarea id="clinical-value" name="value" maxlength="${VALUE_LIMIT}" rows="4"${item?'':' disabled'}${field==='name'?' required':''}>${escape(content)}</textarea></div>
      ${remark('clinical')}<button type="submit" class="submit"${item?'':' disabled'}>提交临床表纠错</button>
    </form></section>`;

  return page('提交纠错','/correct',`${message}<p class="sub">选择要修订的配伍关系或临床字段，填写修订内容及依据。</p><p class="sub"><strong>提交后何时更新？</strong>同一位置采用最新一条赞同票数大于或等于反对票数的修订。新修订从 0:0 起即满足条件。刷新海报即可查看，其他缓存节点最多约 20 秒更新。若反对票超过赞同票，海报会回退到上一条符合条件的修订。若没有，则恢复原始数据。</p><div class="cards">${pairForm}${clinicalForm}</div><script type="module" src="/current-pair.js"></script><script type="module" src="/clinical-editor.js"></script>`);
}

function historyItem(base, row, drugIndex, legendIndex) {
  const clinical = row.kind==='clinical';
  const t = base.clinical.tables.find((table,i)=>String(table.index ?? i+1)===String(row.table));
  const item = t?.items[Number(row.column)-1];
  const drug = id=>drugIndex.get(String(id))?.name ?? '药品';
  const title = clinical ? `第 ${row.table} 表 · 第 ${row.column} 列 · ${item?.name ?? '药品'}` : `${row.a} ${drug(row.a)} × ${row.b} ${drug(row.b)}`;
  const field = clinical ? (Object.hasOwn(FIELD_NAMES,row.field) ? FIELD_NAMES[row.field] : row.field) : '配伍图例';
  const value = clinical ? row.value : `${row.legend_id} · ${legendIndex.get(String(row.legend_id)) ?? '图例'}`;
  const active = row.active===true || row.active===1 || row.active==='1';
  const votes = key=>Number.isSafeInteger(Number(row[key])) && Number(row[key])>=0 ? Number(row[key]) : 0;
  return `<article><div class="meta"><span>#${escape(row.id)}</span><span>${clinical?'临床应用表':'配伍关系'}</span><span>${escape(row.created_at)}</span><span class="badge${active?' active':''}">${active?'已生效':'未生效'}</span></div><h2>${textWithUnits(title)}</h2><dl><dt>${escape(field)}</dt><dd>${clinical && value==='' ? '<em>清空此字段</em>' : textWithUnits(value)}</dd><dt>纠错依据</dt><dd>${textWithUnits(row.remark)}</dd></dl><form class="vote" method="post" action="/vote" aria-label="为纠错 ${escape(row.id)} 投票"><input type="hidden" name="id" value="${escape(row.id)}"><button type="submit" name="direction" value="up">赞同 <span class="num">${votes('up')}</span></button><button type="submit" name="direction" value="down">反对 <span class="num">${votes('down')}</span></button></form></article>`;
}
export function historyPage(base, rows, opts={}) {
  const pageNumber = positive(opts.page,1), pageSize = positive(opts.pageSize,20);
  const total = opts.total != null && Number.isSafeInteger(Number(opts.total)) && Number(opts.total)>=0 ? Number(opts.total) : null;
  const pages = total===null ? null : Math.max(1,Math.ceil(total/pageSize));
  const hasNext = pages!==null ? pageNumber<pages : (opts.hasNext ?? rows.length>=pageSize);
  const drugs = new Map(base.drugs.map(d=>[String(d.seq),d]));
  const legends = new Map(base.legend.map(l=>[String(l.id),l.name]));
  const records = rows.map(row=>historyItem(base,row,drugs,legends)).join('') || '<p class="empty">本页暂无纠错记录。<a href="/correct">提交纠错</a></p>';
  const older = hasNext ? `<a rel="next" href="/history?page=${pageNumber+1}">下一页</a>` : '';
  const newer = pageNumber>1 ? `<a rel="prev" href="/history?page=${pageNumber-1}">上一页</a>` : '';
  const pageNav = `<nav class="pages" aria-label="历史分页">${newer}<span class="num">第 ${pageNumber} 页${pages===null?'':` / 共 ${pages} 页`}</span>${older}</nav>`;
  const message = opts.error ? `<p class="error" role="alert">${escape(opts.error)}</p>` : '';
  return page('投票历史','/history',`${message}<p class="sub">${total===null?'查看纠错依据并投票。':`共 ${total} 条纠错记录`}</p>${records}${pageNav}`);
}
