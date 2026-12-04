// Percent of the original poster width. Keep the decimal representation intact:
// numeric coercion would round or overflow before the browser resolves CSS.
export function requestedZoom(url) {
  const values = url.searchParams.getAll('zoom');
  if (!values.length) return null;
  const value = values[0].trim();
  if (values.length !== 1 || !validPercent(value)) return false;
  return value.replace(/^\+/, '');
}
function validPercent(value) {
  const match = /^\+?(\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.exec(value);
  return Boolean(match && /[1-9]/.test(match[1]));
}
export function invalidZoom() {
  return new Response('缩放百分比应为大于零的数，例如 125.5。', {
    status: 400, headers: {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
  });
}
const customControl = `<label><input type="radio" name="view" id="free-scale">自定义</label><form class="free-scale" method="get" action="/"><label for="zoom-value">缩放百分比</label><input id="zoom-value" name="zoom" type="text" inputmode="decimal" value="100" required>% <button type="submit">应用</button></form>`;

// Canonical live UI is part of the shared cache object. The original template
// and downloaded/exported HTML retain the original static controls and CSP.
export async function liveZoomShell(response) {
  if (!response.ok) return response;
  const page = (await response.text())
    .replace("script-src 'none'", "script-src 'self'")
    .replace("form-action 'none'", "form-action 'self'")
     .replace('</head>', '<style>body:has(#free-scale:checked)>main.poster[data-vector-zoom] [data-static-band]{display:none}body:has(#free-scale:checked)>main.poster[data-vector-zoom] [data-blit]{display:inline}</style><script defer src="/poster-zoom.js"></script></head>')
    .replace('<!--poster-custom-zoom-->', customControl);
  return new Response(page, response);
}

// Personalize only the small leading portion of a cached response. None of the
// arbitrary percentages are persisted. Stop decoding once the toolbar is done.
export async function zoomVariant(response, value) {
  if (!value || !response.ok) return response;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let prefix = '';
  let done = false;
  while (!prefix.includes('</fieldset>')) {
    const next = await reader.read();
    if (next.done) { prefix += decoder.decode(); done = true; break; }
    prefix += decoder.decode(next.value,{stream:true});
  }
  prefix = prefix.replace('id="native" checked', 'id="native"')
    .replace('id="free-scale"', 'id="free-scale" checked')
    .replace('inputmode="decimal" value="100"', `inputmode="decimal" value="${value}"`)
    .replace('</head>', `<style id="initial-percent">.poster{--poster-percent:${value}}${Number(value)>200?'body:has(#free-scale:checked)>main.poster:not([data-client-zoom]) [data-static-band]{display:none}body:has(#free-scale:checked)>main.poster:not([data-client-zoom]) [data-blit]{display:inline}':''}</style></head>`);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(prefix)); if(done){controller.close();reader.releaseLock();} },
    async pull(controller) {
      const next = await reader.read();
      if(next.done){ const tail=decoder.decode(); if(tail)controller.enqueue(encoder.encode(tail));controller.close();reader.releaseLock(); }
      else {const text=decoder.decode(next.value,{stream:true}); if(text)controller.enqueue(encoder.encode(text));}
    },
    cancel(reason){return reader.cancel(reason);}
  });
  const headers=new Headers(response.headers);
  headers.delete('Content-Length'); headers.delete('ETag'); headers.delete('Content-Encoding');
  headers.set('Cache-Control','no-store');
  return new Response(stream,{status:response.status,headers});
}
