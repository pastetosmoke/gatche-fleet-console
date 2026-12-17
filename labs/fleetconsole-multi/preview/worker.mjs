const headers={
 'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(self)'
};
const assets=new Set(['/app.js','/style.css','/app.webmanifest','/icon.svg','/sw.js','/jsqr.js','/preview-client.js']);
function make(body,status){return new Response(body,{status,headers});}
export default {async fetch(req,env){
 const deadline=typeof env.PUBLIC_UNTIL==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(env.PUBLIC_UNTIL)?Date.parse(env.PUBLIC_UNTIL):NaN;
 if(!Number.isFinite(deadline)||Date.now()>=deadline)return make('検証版の公開は終了しました。',410);
 if(!['GET','HEAD'].includes(req.method))return make('Method Not Allowed',405);
 const u=new URL(req.url);
 if(u.pathname==='/preview-status')return make(null,204);
 if(['/','/index.html','/console','/inventory','/claim'].includes(u.pathname))u.pathname='/';
 else if(!assets.has(u.pathname))return make('Not Found',404);
 const r=await env.ASSETS.fetch(new Request(u,req));
 const h=new Headers(r.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
 return new Response(r.body,{status:r.status,headers:h});
}};
