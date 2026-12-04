import {requestedZoom, invalidZoom, zoomVariant} from './zoom.js';
import worker from './index.js';
import {rateGate} from './quota.js';

const canonical = path=>path==='/export.json' || path==='/export.html' ? path : '/';
const isCacheable = path=>['/','/injection_compat.html','/export.json','/export.html'].includes(path);
const internalKey = (request,path) => new Request(new URL('/_cached/p3'+canonical(path),request.url));
const publicResult = resp => {
  const copy=new Response(resp.body,resp);
  copy.headers.set('Cache-Control','no-store');
  copy.headers.set('X-Content-Type-Options','nosniff');
  return copy;
};
export default {
  async fetch(request, env, ctx) {
    const denied = await rateGate(request,env);
    if(denied) return denied;
    const url = new URL(request.url);
    const {pathname} = url;
    const percent = canonical(pathname) === '/' && isCacheable(pathname) ? requestedZoom(url) : null;
    if (percent === false) return invalidZoom();
    if(!isCacheable(pathname)) {
      const resp=await worker.fetch(request,env,ctx);
      if(request.method==='POST' && resp.status>=200 && resp.status<400 && ![304].includes(resp.status)) {
        await Promise.all(['/','/export.json','/export.html'].map(path=>caches.default.delete(internalKey(request,path))));
      }
      return publicResult(resp);
    }
    const key=internalKey(request,pathname),cache=caches.default;
    const hit=await cache.match(key);
    if(hit)return zoomVariant(publicResult(hit), percent);
    const publicRequest = new Request(new URL(canonical(pathname),request.url));
    const raw = await worker.fetch(publicRequest,env,ctx);
    const response = new Response(raw.body,raw);
    if (response.ok && !response.headers.has('Set-Cookie')) {
      const cached = response.clone();
      cached.headers.set('Cache-Control','public, max-age=20');
      await cache.put(key,cached);
    }
    return zoomVariant(publicResult(response), percent);
  }
};
