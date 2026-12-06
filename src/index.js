import { exportData } from './export-data.js';
import {invalidZoom, liveZoomShell, requestedZoom, zoomVariant} from './zoom.js';
import { ensureSchema } from './d1-schema.js';
import { correctPage, historyPage } from './ui.js';
import { mergedData, renderPoster } from './poster.js';

const COOKIE = '__Host-cf-voter';
const BODY_LIMIT = 8192;
const PAGE_SIZE = 25;
const FIELDS = new Set(['name','spec','ph','effect','usage','adverse','caution']);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function invalid(message) { throw new RequestError(400, message); }
function integer(input, label, max = Number.MAX_SAFE_INTEGER) {
  if (!/^[1-9][0-9]*$/.test(input ?? '') || !Number.isSafeInteger(Number(input)) || Number(input) > max) {
    invalid(`${label}无效`);
  }
  return Number(input);
}
function text(form, key, max, required) {
  const input = form.get(key);
  if (input === null || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(input)) invalid(`${key} 内容无效`);
  const value = input.replace(/\r\n?/g, '\n').trim();
  if ((required && !value) || [...value].length > max) invalid(`${key} 必须${required ? '非空且' : ''}在 ${max} 字以内`);
  return value;
}
function sameOrigin(request) {
  const expected = new URL(request.url).origin;
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') throw new RequestError(403,'表单来源无效');
  const origin = request.headers.get('Origin');
  let refererOrigin;
  try { refererOrigin = new URL(request.headers.get('Referer')).origin; } catch { /* Optional fallback. */ }
  if ((origin ?? refererOrigin) !== expected) throw new RequestError(403,'请从本站表单提交');
}
async function readForm(request) {
  sameOrigin(request);
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new RequestError(415,'表单编码无效');
  }
  if (Number(request.headers.get('Content-Length')) > BODY_LIMIT) throw new RequestError(413,'表单超过 8 KiB');
  if (!request.body) invalid('表单为空');
  const reader = request.body.getReader();
  const buffer = new Uint8Array(BODY_LIMIT);
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (size + value.byteLength > BODY_LIMIT) {
        void reader.cancel().catch(() => {});
        throw new RequestError(413,'表单超过 8 KiB');
      }
      buffer.set(value,size);
      size += value.byteLength;
    }
  } finally { reader.releaseLock(); }
  let raw;
  try { raw = new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,size)); }
  catch { invalid('表单 UTF-8 编码无效'); }
  const form = new URLSearchParams(raw);
  if (new Set(form.keys()).size !== form.size) invalid('同名字段重复');
  return form;
}
async function baseline(env,request) {
  const asset = await env.ASSETS.fetch(new URL('/base.json', request.url));
  if (!asset.ok) throw new Error('base.json unavailable');
  return asset.json();
}
function parseRevision(form, base) {
  const kind = form.get('kind');
  const remark = text(form,'remark',500,true);
  if (kind === 'pair') {
    const a = integer(form.get('a'),'药品编号',400), b = integer(form.get('b'),'药品编号',400);
    const id = integer(form.get('legend_id'),'图例',8);
    const ids = new Set(base.drugs.map(d => d.seq));
    if (a === b || !ids.has(a) || !ids.has(b) || !base.legend.some(l => l.id === id)) invalid('请选择两个不同的现有药品和有效图例');
    return [kind,Math.min(a,b),Math.max(a,b),id,null,null,null,null,remark];
  }
  if (kind === 'clinical') {
    let t = form.get('table'), c = form.get('column');
    if (form.has('clinical_key')) {
      const parts = /^([1-9][0-9]*):([1-9][0-9]*)$/.exec(form.get('clinical_key'));
      if (!parts || (t !== null && t !== parts[1]) || (c !== null && c !== parts[2])) invalid('临床列位置无效');
      [,t,c] = parts;
    }
    const table = integer(t,'表号',6), column = integer(c,'列号',21), field = form.get('field');
    if (!FIELDS.has(field) || !base.clinical.tables.find(v => v.index === table)?.items[column-1]) invalid('临床字段或位置无效');
    return [kind,null,null,null,table,column,field,text(form,'value',2000,field === 'name'),remark];
  }
  invalid('纠错类型无效');
}
function identity(request) {
  const token = (request.headers.get('Cookie') ?? '').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length+1);
  if (/^[0-9a-f]{64}$/.test(token ?? '')) return {token};
  const fresh = hex(crypto.getRandomValues(new Uint8Array(32)));
  return {token:fresh, cookie:`${COOKIE}=${fresh}; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax`};
}
function privateResponse(body,status,type,extra={}) {
  return new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...extra}});
}
const html = (body,status=200,extra={}) => privateResponse(body,status,'text/html; charset=utf-8',extra);
const message = (body,status,extra={}) => privateResponse(body,status,'text/plain; charset=utf-8',extra);
const redirect = (cookie) => privateResponse(null,303,'text/plain',{'Location':'/history',...(cookie ? {'Set-Cookie':cookie} : {})});
const row = r => ({...r,active:Boolean(r.active)});

// Both paths share exactly the same eligibility and per-target ordering via revision_state.
export async function activeRows(db) {
  const {results} = await db.prepare('SELECT * FROM revision_state WHERE up >= down AND active=1 ORDER BY id').all();
  return results.map(row);
}
export async function handle(request,env) {
  const url = new URL(request.url), path = url.pathname;
  const writes = path === '/revisions' || path === '/vote';
  if (!writes && !['/','/injection_compat.html','/correct','/history','/export.json','/export.html'].includes(path)) {
    return env.ASSETS.fetch(request);
  }
  if (request.method !== (writes ? 'POST' : 'GET')) return message('请求方法无效',405,{Allow:writes?'POST':'GET'});
  const home = path === '/' || path === '/injection_compat.html';
  const percent = home ? requestedZoom(url) : null;
  if (percent === false) return invalidZoom();
  await ensureSchema(env.DB);
  if (writes) {
    const form = await readForm(request);
    if (path === '/vote') {
      const id = integer(form.get('id'),'纠错编号'), direction = form.get('direction');
      if (direction !== 'up' && direction !== 'down') invalid('投票方向无效');
      const user = identity(request);
      const voter = hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.token))));
      // Existence check and insert run in the same statement. A missing id adds no vote.
      const result = await env.DB.prepare(`INSERT INTO votes(revision_id,voter,direction)
        SELECT id,?,? FROM revisions WHERE id=?
        ON CONFLICT(revision_id,voter) DO UPDATE SET direction=excluded.direction
        WHERE votes.direction <> excluded.direction`).bind(voter,direction,id).run();
      if (!result.meta.changes && !await env.DB.prepare('SELECT id FROM revisions WHERE id=?').bind(id).first()) {
        throw new RequestError(404,'纠错记录不存在');
      }
      return redirect(user.cookie);
    }
    const base = await baseline(env,request);
    let fields;
    try { fields = parseRevision(form,base); }
    catch (error) {
      if (!(error instanceof RequestError)) throw error;
      const current = mergedData(base,await activeRows(env.DB));
      return html(correctPage(current,error.message,{a:form.get('a'),b:form.get('b'),table:form.get('table'),column:form.get('column'),field:form.get('field'),draft:form.get('value')}),error.status);
    }
    await env.DB.prepare(`INSERT INTO revisions(kind,a,b,legend_id,table_no,column_no,field,value,remark)
      VALUES(?,?,?,?,?,?,?,?,?)`).bind(...fields).run();
    return redirect();
  }
  if (path === '/history') {
    const page = integer(url.searchParams.get('page') ?? '1','页码',1000);
    const [base,listing] = await Promise.all([baseline(env,request),env.DB.prepare('SELECT * FROM revision_state ORDER BY id DESC LIMIT ? OFFSET ?').bind(PAGE_SIZE+1,(page-1)*PAGE_SIZE).all()]);
    const user = identity(request);
    return html(historyPage(base,listing.results.slice(0,PAGE_SIZE).map(row),{page,pageSize:PAGE_SIZE,hasNext:page<1000 && listing.results.length>PAGE_SIZE,hasPrevious:page>1}),200,user.cookie?{'Set-Cookie':user.cookie}:{});
  }
  const [base,active] = await Promise.all([baseline(env,request),activeRows(env.DB)]);
  const data = await mergedData(base,active);
  if (path === '/correct') {
    const {searchParams} = url;
    const selected = Object.fromEntries(['a','b','table','column','field'].map(k=>[k,searchParams.get(k)]));
    return html(correctPage(data,'',selected));
  }
  if (path === '/export.json') return Response.json(exportData(data));
  const template = await env.ASSETS.fetch(new URL('/injection_compat.html',request.url));
  if (!template.ok) throw new Error('poster template unavailable');
  const poster = await renderPoster(template,data,active,path === '/export.html' ? {snapshotOrigin:url.origin} : {});
  return home ? zoomVariant(await liveZoomShell(poster), percent) : poster;
}
export default {async fetch(request,env) {
  try { return await handle(request,env); }
  catch (error) {
    if (error instanceof RequestError) return message(error.message,error.status);
    if (`${error.message} ${error.cause?.message ?? ''}`.includes('daily_write_limit')) {
      const retry = String(86400 - Math.floor(Date.now()/1000)%86400);
      return message('本站今日提交次数已达上限',429,{'Retry-After':retry});
    }
    console.error('Worker request failed',error.message);
    return message('服务暂时不可用',500);
  }
}};
