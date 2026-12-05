import entry from './entry.js';
import {dynamicPaths} from './quota.js';

const mount = '/ic513';
const dynamic = new Set(dynamicPaths);
const assets = new Set(['/base.json', '/literature_sources.html', '/poster-zoom.js', '/current-pair.js','/clinical-editor.js']);

// Resolve relative links against the inner route, including for the bare /ic513 URL.
export function mountedLink(value, innerUrl) {
  if (!value || value.startsWith('#')) return value;
  let url;
  try { url = new URL(value, innerUrl); } catch { return value; }
  if (url.origin !== innerUrl.origin || url.pathname === mount || url.pathname.startsWith(mount + '/')) return value;
  if (!dynamic.has(url.pathname) && !assets.has(url.pathname)) return value;
  const path = mount + url.pathname + url.search + url.hash;
  return /^https?:\/\//i.test(value) ? url.origin + path : path;
}

function mountedResponse(response, innerUrl) {
  const headers = new Headers(response.headers);
  if (headers.has('Location')) headers.set('Location', mountedLink(headers.get('Location'), innerUrl));
  if (!response.body || !/^text\/html\b/i.test(headers.get('Content-Type') ?? '')) {
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  }
  for (const header of ['Content-Length', 'Content-Encoding', 'ETag', 'Content-MD5']) headers.delete(header);
  const rewriter = new HTMLRewriter();
  for (const attr of ['href','src','action','formaction']) {
    rewriter.on(`[${attr}]`, {element(el) {
      const before = el.getAttribute(attr);
      const after = mountedLink(before, innerUrl);
      if (after !== before) el.setAttribute(attr, after);
    }});
  }
  return rewriter.transform(new Response(response.body, {status: response.status, statusText: response.statusText, headers}));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== mount && !url.pathname.startsWith(mount + '/')) return entry.fetch(request, env, ctx);
    url.pathname = url.pathname.slice(mount.length) || '/';
    const innerRequest = new Request(url, request);
    if (assets.has(url.pathname)) {
      if (!['GET','HEAD'].includes(request.method)) return new Response('请求方法无效', {status:405, headers:{Allow:'GET, HEAD'}});
      return mountedResponse(await env.ASSETS.fetch(innerRequest), url);
    }
    if (!dynamic.has(url.pathname)) return new Response('页面不存在', {status:404});
    // Keep the original host, Origin, client IP, cookies and request body. Both
    // URL aliases share quota and canonical objects; rewrite only after cache lookup.
    return mountedResponse(await entry.fetch(innerRequest, env, ctx), url);
  }
};
