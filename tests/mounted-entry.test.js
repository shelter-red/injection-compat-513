import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import mounted, {mountedLink} from '../src/mounted-entry.js';

const base=new URL('https://hosp.shelter.red/history?page=2');
test('子路径：导航、翻页、缩放脚本、表单和下载文献链接',()=>{
  for(const [input,expected] of [
    ['/','/ic513/'],['/history?page=3','/ic513/history?page=3'],['/correct','/ic513/correct'],
    ['/revisions','/ic513/revisions'],['/vote','/ic513/vote'],['/export.html','/ic513/export.html'],['/export.json','/ic513/export.json'],
    ['/poster-zoom.js','/ic513/poster-zoom.js'],['/current-pair.js','/ic513/current-pair.js'],['/correct?a=2&b=1','/ic513/correct?a=2&b=1'],['literature_sources.html#p1-2','/ic513/literature_sources.html#p1-2'],
    [base.origin+'/literature_sources.html#p1-2',base.origin+'/ic513/literature_sources.html#p1-2'],
    ['/ic513/history','/ic513/history'],['#local','#local'],['https://pubmed.ncbi.nlm.nih.gov/123/','https://pubmed.ncbi.nlm.nih.gov/123/']
  ])assert.equal(mountedLink(input,base),expected);
});
test('子路径：仅分发 public 中已发布的静态资源', async()=>{
  const files=new Set(await readdir(new URL('../public/',import.meta.url)));
  const env={ASSETS:{async fetch(request){const name=new URL(request.url).pathname.slice(1);assert.ok(files.has(name));return new Response(name);}}};
  for(const file of ['base.json','poster-zoom.js','current-pair.js','literature_sources.html']) {
    const res=await mounted.fetch(new Request(base.origin+'/ic513/'+file),env,{});assert.equal(await res.text(),file);
  }
  assert.equal((await mounted.fetch(new Request(base.origin+'/ic513/no-such.asset'),env,{})).status,404);
  assert.equal((await mounted.fetch(new Request(base.origin+'/ic513/base.json',{method:'POST'}),env,{})).status,405);
});
test('子路径：与根路径共用限流键，使用真实请求来源校验 POST',async()=>{
  const keys=[];
  const env={DB:{prepare(){return {first:async()=>({ok:1}),all:async()=>({results:[{name:'0001.sql'}]})}}},VOTE_LIMIT:{limit:async({key})=>{keys.push(key);return {success:true}}},SITE_LIMIT:{limit:async()=>({success:true})}};
  for(const prefix of ['', '/ic513']) {
    const r=await mounted.fetch(new Request(base.origin+prefix+'/vote',{method:'POST', headers:{Origin:'https://other.example','CF-Connecting-IP':'192.0.2.10','Content-Type':'application/x-www-form-urlencoded'},body:'id=1&direction=up'}),env,{});
    assert.equal(r.status,403);
  }
  assert.deepEqual(keys,['192.0.2.10','192.0.2.10']);
  env.VOTE_LIMIT.limit=async()=>({success:false});
  assert.equal((await mounted.fetch(new Request(base.origin+'/ic513/vote',{method:'POST'}),env,{})).status,429);
});
