const routes = new Map([
  ['/', ['GET','READ_LIMIT']], ['/injection_compat.html',['GET','READ_LIMIT']],
  ['/correct',['GET','READ_LIMIT']], ['/history',['GET','READ_LIMIT']],
  ['/export.json',['GET','EXPORT_LIMIT']], ['/export.html',['GET','EXPORT_LIMIT']], ['/revisions',['POST','SUBMIT_LIMIT']], ['/vote',['POST','VOTE_LIMIT']]
]);
export const dynamicPaths = [...routes.keys()];
function reject(status,text,more={}) {
  return new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',...more}});
}
function actor(request) {
  const ip=request.headers.get('CF-Connecting-IP') || 'local';
  if (!ip.includes(':')) return ip;
  // Group IPv6 clients by their /64 prefix, including compressed addresses.
  const [left,right='']=ip.toLowerCase().split('::');
  const a=left.split(':').filter(Boolean), b=right.split(':').filter(Boolean);
  const expanded=[...a,...Array(Math.max(0,8-a.length-b.length)).fill('0'),...b];
  return expanded.slice(0,4).map(n=>parseInt(n,16).toString(16)).join(':');
}
export async function rateGate(request,env) {
  const path=new URL(request.url).pathname;
  const [method,binding]=routes.get(path)??[];
  if(!method)return reject(404,'页面不存在');
  if(request.method!==method)return reject(405,'请求方法无效',{Allow:method});
  if(request.url.length>2048)return reject(414,'地址过长');
  if(method==='POST' && Number(request.headers.get('Content-Length'))>8192)return reject(413,'表单内容过长');
  if(method==='POST' && env.READ_ONLY==='1')return reject(503,'站点当前为只读模式');
  try {
    if(!(await env[binding].limit({key:actor(request)})).success || !(await env.SITE_LIMIT.limit({key:'site'})).success)
      return reject(429,'请求过于频繁，请一分钟后重试。',{'Retry-After':'60'});
  } catch {return reject(503,'限流服务暂不可用，请稍后重试。',{'Retry-After':'60'});}
  return null;
}
