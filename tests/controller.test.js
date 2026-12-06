import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import worker, { activeRows } from '../src/index.js';

const schema = await readFile(new URL('../migrations/0001.sql',import.meta.url),'utf8');
const origin = 'https://test.invalid';
const pair = {kind:'pair',a:'2',b:'1',legend_id:'5',remark:'示例出处'};
const clinical = {kind:'clinical',clinical_key:'1:1',field:'ph',value:'6.4',remark:'原图第1列'};
function setup(t, initialPairs=[]) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys=ON');
  sql.exec(schema);
  // This fixture models a database already migrated by Wrangler's CLI.
  sql.exec("CREATE TABLE d1_migrations(name TEXT UNIQUE); INSERT INTO d1_migrations(name) VALUES('0001.sql')");
  const base = {drugs:[1,2].map(seq=>({seq,name:`药品${seq}`,declared:{},compat:{}})), pairs:initialPairs,meta:{},stats:{},
    clinical:{tables:[{index:1,items:[{name:'药品',ph:'6.2'}]}]}, legend:[{id:5,name:'图例五',color:'black',display_hex:'#222'},{id:6,name:'图例六',color:'gray',display_hex:'#777'},{id:8,name:'空格',color:'blank'}]};
  const template='<!doctype html><html><head><style></style></head><body><a href="literature_sources.html">文献</a><table class="pt-table pt-clin" data-table="1"><tr data-field="ph"><td data-column="1"><div class="pt-cell"><span>6.2</span></div></td></tr></table><svg><g id="matrix-column-axis"></g></svg></body></html>';
  const env={DB:{prepare(query){const stmt=sql.prepare(query);let args=[];return {
    bind(...values){args=values;return this;},async first(){return stmt.get(...args)??null;},async all(){return {results:stmt.all(...args)};},async run(){return {meta:stmt.run(...args)};}
  };}},ASSETS:{async fetch(request){const path=new URL(request instanceof Request?request.url:request).pathname;
    if(path==='/base.json')return Response.json(base);
    if(path==='/injection_compat.html')return new Response(template);
    return new Response('asset '+path);
  }}};
  const req=(path,init)=>worker.fetch(new Request(origin+path,init),env);
  const post=(path,fields,headers={})=>req(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(fields)});
  const create=(x=pair)=>post('/revisions',x);
  const vote=(id,direction,cookie='')=>post('/vote',{id,direction},{Cookie:cookie});
  const usage=kind=>sql.prepare('SELECT used FROM daily_writes WHERE day=date(\'now\') AND kind=?').get(kind)?.used??0;
  const win=async()=> (await activeRows(env.DB)).map(x=>x.id);
  return {req,post,create,vote,sql,usage,win};
}

test('0:0 生效、同目标最新胜出、改票回退和平票恢复，所有读取端一致',async t=>{
  const h=setup(t);
  assert.equal((await h.create()).status,303);
  assert.equal((await h.create({...pair,a:'1',b:'2',legend_id:'6'})).status,303);
  assert.deepEqual(await h.win(),[2]);
  const history=await h.req('/history');
  const cookie=history.headers.get('Set-Cookie').split(';')[0];
  assert.match(history.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Lax/);
  assert.match(await history.text(),/已生效/);
  assert.equal((await h.vote(2,'down',cookie)).status,303);
  assert.deepEqual(await h.win(),[1]);
  assert.equal((await h.vote(2,'down',cookie)).status,303);assert.equal(h.usage('votes'),1);
  const second=await h.vote(2,'up');assert.equal(second.status,303);assert.deepEqual(await h.win(),[2]);
  assert.equal((await h.vote(2,'up',cookie)).status,303);
  assert.equal(h.sql.prepare('SELECT count(*) AS n FROM votes').get().n,2);
  assert.deepEqual({...h.sql.prepare('SELECT up,down FROM revisions WHERE id=2').get()},{up:2,down:0});
  const exportRes=await h.req('/export.json');assert.equal(exportRes.headers.get('Set-Cookie'),null);
  const exported = await exportRes.json();
  assert.deepEqual(Object.keys(exported), ['drugs','clinical']);
  assert.equal(Array.isArray(exported.drugs),false);
  assert.deepEqual(Object.keys(exported.drugs),['1','2']);
  assert.deepEqual(exported.drugs['1'].compat,{'图例六':['2']});
  assert.deepEqual(exported.drugs['2'].compat,{'图例六':['1']});
  assert.equal(exported.drugs[exported.drugs['1'].compat['图例六'][0]].name,'药品2');
  assert.equal(Object.hasOwn(exported.drugs['1'],'seq'),false);
  for(const path of ['/','/injection_compat.html']){const res=await h.req(path);assert.equal(res.headers.get('Set-Cookie'),null);assert.match(await res.text(),/data-community="2"/);}
  assert.equal(await (await h.req('/other.css')).text(),'asset /other.css');
});

test('临床字段独立选取，支持键或表列编号，允许清空非药名字段',async t=>{
  const h=setup(t);await h.create(clinical);await h.create({...clinical,value:'7.1'});
  await h.create({kind:'clinical',table:'1',column:'1',field:'spec',value:'',remark:'该格空白'});
  assert.deepEqual(await h.win(),[2,3]);
  const data = await (await h.req('/export.json')).json();
  assert.deepEqual(data.clinical, [{name:'药品',ph:'7.1',spec:''}]);
  const res=await h.req('/correct');
  assert.equal(res.status,200);
  const correction=await res.text();
  assert.match(correction,/0:0 起即满足条件/);
  assert.match(correction,/刷新海报即可查看/);
  assert.match(correction,/其他缓存节点最多约 20 秒更新/);
  assert.match(correction,/回退到上一条符合条件的修订/);
});

test('验证来源、必填备注、请求字节数、药品、临床键及投票方向',async t=>{
  const h=setup(t);
  for (const item of [{...pair,remark:' \t '},{...pair,remark:''},{...pair,a:'1'},{...pair,b:'-3'}, {...pair,a:'1e2'},{...pair,legend_id:'9'}, {...pair,a:'3'}, {...pair,remark:'字'.repeat(501)}, {...clinical,column:'2'}, {...clinical,clinical_key:'1:2'}, {...clinical,field:'any'}, {...clinical,field:'name',value:' '},{...clinical,value:'abc\0x'}]) assert.equal((await h.create(item)).status,400);
  assert.equal((await h.post('/revisions',pair,{Origin:'https://elsewhere.invalid'})).status,403);
  assert.equal((await h.post('/revisions',pair,{Origin:'null'})).status,403);
  assert.equal((await h.post('/revisions',pair,{'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await h.post('/vote',{id:'1',direction:'up'},{Origin:'https://elsewhere.invalid'})).status,403);
  assert.equal((await h.post('/revisions',pair,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await h.req('/revisions',{method:'POST',body:new URLSearchParams(pair)})).status,403);
  assert.equal((await h.create({...pair,remark:'x'.repeat(8192)})).status,413);
  assert.equal((await h.req('/revisions',{method:'POST',headers:{Origin:origin},body:new URLSearchParams([...Object.entries(pair),['a','2']])})).status,400);
  assert.equal((await h.vote(777,'up')).status,404);assert.equal((await h.vote(1,'other')).status,400);
  assert.equal((await h.req('/history?page=1001')).status,400);assert.equal((await h.req('/vote')).status,405);
  assert.equal(h.usage('revisions'),0);assert.equal(h.usage('votes'),0);
});

test('UTC 写预算与业务提交原子化，重复票不计费，次日独立计数',async t=>{
  const h=setup(t);h.sql.exec('UPDATE write_limits SET max_writes=1');
  assert.equal((await h.create()).status,303);
  let r=await h.create();assert.equal(r.status,429);assert.ok(+r.headers.get('Retry-After')>0);assert.equal(h.usage('revisions'),1);
  const vote=await h.vote(1,'up');const cookie=vote.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await h.vote(1,'up',cookie)).status,303);assert.equal((await h.vote(1,'down',cookie)).status,429);
  assert.equal((await h.vote(1,'down')).status,429);assert.equal(h.sql.prepare('SELECT count(*) AS n FROM votes').get().n,1);
  assert.deepEqual({...h.sql.prepare('SELECT up,down FROM revisions').get()},{up:1,down:0});
  assert.equal(h.usage('votes'),1);h.sql.exec("UPDATE daily_writes SET day=date('now','-1 day')");
  assert.equal((await h.vote(1,'down',cookie)).status,303);assert.equal((await h.create()).status,303);
  assert.equal(h.usage('votes'),1);assert.equal(h.usage('revisions'),1);
});

test('历史跨页仍按全库计算生效记录，D1 兜底约束拒绝不规范目标',async t=>{
  const h=setup(t);for(let i=0;i<26;i++)await h.create();assert.deepEqual(await h.win(),[26]);
  const first=await (await h.req('/history')).text(), next=await (await h.req('/history?page=2')).text();
  assert.equal((first.match(/<article>/g)??[]).length,25);assert.match(first,/page=2/);assert.equal((next.match(/<article>/g)??[]).length,1);assert.match(next,/#1</);assert.doesNotMatch(next,/class="badge active"/);
  assert.throws(()=>h.sql.exec("INSERT INTO revisions(kind,a,b,legend_id,remark) VALUES ('pair',2,1,5,'r')"));
  assert.throws(()=>h.sql.exec("INSERT INTO revisions(kind,table_no,column_no,field,value,remark) VALUES('clinical',1,15,'ph','7','r')"));
  assert.throws(()=>h.sql.exec("INSERT INTO revisions(kind,a,b,legend_id,remark) VALUES ('pair',1,2,5,'  ')"));
  assert.equal(h.usage('revisions'),26);
});

test('下载 HTML 快照包含与主页一致的两类生效修订，投票撤回后重算',async t=>{
  const h=setup(t);
  await h.create(pair); await h.create(clinical);
  const download=await h.req('/export.html');
  assert.equal(download.status,200);
  assert.equal(download.headers.get('X-Poster-Export'),'merged-html-v1');
  assert.match(download.headers.get('Content-Disposition'),/attachment; filename="injection_compat.html"/);
  const snap=await download.text();
  assert.match(snap,/name="poster-export" content="merged-html-v1"/);
  assert.match(snap,/href="https:\/\/test.invalid\/literature_sources.html"/);
  assert.doesNotMatch(snap,/<script\b|href="\/vote"|href="\/correct"/i);
  const live=await (await h.req('/')).text();
  for(const page of [snap,live]) {assert.match(page,/data-community="1"/);assert.match(page,/<span>6\.4<\/span>/);}
  assert.equal(await (await h.req('/export.html')).text(),snap);
  await h.vote(2,'down');
  assert.match(await (await h.req('/export.html')).text(),/<span>6\.2<\/span>/);
});


test('纠错页双向显示当前所有图例，投票回退和空缺与实时导出一致',async t=>{
  const h=setup(t,[{a:1,b:2,color:'black',legend_id:5},{a:1,b:2,color:'gray',legend_id:6},{a:1,b:2,color:'dark_pending',legend_id:null}]);
  async function check(query, mask, message) {
    const response=await h.req('/correct?'+query);
    assert.equal(response.status,200);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const body=await response.text();
    const output=body.match(/<output id="current-pair"[^>]*data-index="([A-Za-z0-9+/=]*)"[^>]*>([^<]*)<\/output>/);
    assert.equal(output[2],message);
    assert.equal(Buffer.from(output[1],'base64')[0],mask);
    assert.match(body,/<option value="" selected disabled>请选择<\/option><option value="5">5 · 图例五/);
    return body;
  }
  const multiple='5 · 图例五；6 · 图例六；待核实（图例 5 或 6 尚待区分）';
  await check('a=1&b=2',176,multiple);
  const reverse=await check('a=2&b=1',176,multiple);
  assert.match(reverse,/name="a" value="2"><input type="hidden" name="b" value="1"/);
  await h.create({...pair,legend_id:'6'});
  await check('a=1&b=2',32,'6 · 图例六');
  await h.create({...pair,legend_id:'8'});
  await check('a=2&b=1',0,'8 · 空格（无确定配伍资料）');
  await h.vote(2,'down'); await check('a=1&b=2',32,'6 · 图例六');
  await h.vote(1,'down'); await check('a=1&b=2',176,multiple);
  const same=await check('a=2&b=2',176,'请选择两种不同的药品。');
  assert.match(same,/name="save-pair"[^>]*disabled/);
});


test('临床纠错页按表列和字段回填生效值，改票后回填恢复值',async t=>{
  const h=setup(t);
  const get=async()=> (await h.req('/correct?table=1&column=1&field=ph')).text();
  const contents=page=>page.match(/<textarea id="clinical-value"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  assert.equal(contents(await get()),'6.2');
  await h.create(clinical);
  assert.equal(contents(await get()),'6.4');
  await h.vote(1,'down');
  assert.equal(contents(await get()),'6.2');
  const invalid=await h.create({...clinical,clinical_key:'1:1',table:'1',column:'1',value:'草稿<',remark:' '});
  assert.equal(invalid.status,400);
  const invalidBody=await invalid.text();
  assert.match(invalidBody,/其他缓存节点最多约 20 秒更新/);
  assert.equal(contents(invalidBody),'草稿&lt;');
});
