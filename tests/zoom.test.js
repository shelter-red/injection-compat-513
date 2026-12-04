import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import entry from '../src/entry.js';
import controller from '../src/index.js';
import {liveZoomShell, requestedZoom, zoomVariant} from '../src/zoom.js';

const origin='https://test.invalid';
const parse=value=>requestedZoom(new URL('/?zoom='+encodeURIComponent(value),origin));
const source=await readFile(new URL('../public/injection_compat.html',import.meta.url),'utf8');

test('百分比接受任意位数的小数和指数形式，并拒绝非正数及 CSS 文本',()=>{
  for(const value of ['.01','1e-450','1e450','125.75','5000000000000000000','0.00000000001']) assert.equal(parse(value),value);
  for(const value of ['0','0.000','0e4','-1','Infinity','NaN','100%','12px','50; color:red','']) assert.equal(parse(value),false);
  assert.equal(requestedZoom(new URL('/?zoom=80&zoom=120',origin)),false);
});

test('静态原件保留原生缩放，网站使用外置增强脚本及 GET 表单',async()=>{
  assert.doesNotMatch(source,/<script\b|maximum-scale|user-scalable\s*=\s*(?:no|0)/i);
  const shell=await (await liveZoomShell(new Response(source))).text();
  const custom=await (await zoomVariant(new Response(shell),'125.5')).text();
  assert.match(custom,/<form class="free-scale" method="get" action="\/">/);
  assert.match(custom,/id="free-scale" checked/);
  assert.match(custom,/--poster-percent:125\.5/);
  assert.match(custom,/src="\/poster-zoom\.js"/);
  assert.match(custom,/form-action 'self'/);
  assert.doesNotMatch(custom,/maximum-scale|user-scalable\s*=\s*(?:no|0)/i);
  assert.equal(custom.slice(custom.indexOf('</fieldset>')),shell.slice(shell.indexOf('</fieldset>')));
});

test('连续不同倍率共用默认缓存，默认主页和 HTML 导出内容独立',async t=>{
  const objects=new Map();
  const cache={match:async k=>objects.get(k.url)?.clone(),put:async(k,r)=>objects.set(k.url,r),delete:async k=>objects.delete(k.url)};
  const saved=Object.getOwnPropertyDescriptor(globalThis,'caches');
  Object.defineProperty(globalThis,'caches',{value:{default:cache},configurable:true});
  t.after(()=>saved?Object.defineProperty(globalThis,'caches',saved):delete globalThis.caches);
  let builds=0;
  t.mock.method(controller,'fetch',async r=>{
    builds++;
    assert.equal(new URL(r.url).search,'');
    return new URL(r.url).pathname==='/'?liveZoomShell(new Response(source)):new Response(source);
  });
  const limit={limit:async()=>({success:true})};const env={READ_LIMIT:limit,EXPORT_LIMIT:limit,SITE_LIMIT:limit};
  const get=path=>entry.fetch(new Request(origin+path),env,{});
  assert.equal((await get('/?zoom=0')).status,400);
  assert.equal(builds,0);
  for(const v of ['85.5','1e4','.125']) {
    const response=await get('/injection_compat.html?zoom='+v);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    assert.ok((await response.text()).includes(`--poster-percent:${v}`));
  }
  assert.doesNotMatch(await (await get('/')).text(),/id="free-scale" checked/);
  assert.equal(objects.size,1); assert.equal(builds,1);
  assert.doesNotMatch(await (await get('/export.html?zoom=321')).text(),/<script\b/);
  assert.equal(objects.size,2);
});
