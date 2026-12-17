import {createServer} from 'node:http';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import QRCode from 'qrcode';
import {Fleet,Fault,fail} from './core.mjs';
const home=dirname(fileURLToPath(import.meta.url));
const hash=s=>createHash('sha256').update(s).digest();
const eq=(a,b)=>typeof a==='string'&&timingSafeEqual(hash(a),hash(b));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'Permissions-Policy':'camera=(self)'};
const files=new Map([['/app.js',['public/app.js','text/javascript']],['/style.css',['public/style.css','text/css']],['/app.webmanifest',['public/app.webmanifest','application/manifest+json']],['/icon.svg',['public/icon.svg','image/svg+xml']],['/sw.js',['public/sw.js','text/javascript']],['/jsqr.js',['node_modules/jsqr/dist/jsQR.js','text/javascript']]]);
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'json_required');let n=0;const chunks=[];for await(const c of req){n+=c.length;if(n>8192)fail(413,'payload_limit');chunks.push(c)}
 let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail(400,'invalid_json')}
 if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'invalid_json');return b;}
export function createFleetLab({password,operatorPassword,viewerPassword,dataFile,now=Date.now}={}){
 if(!password||password.length<12)throw Error('Use a unique lab password, minimum 12 characters.');
 const secrets={admin:password,operator:operatorPassword,viewer:viewerPassword}, sessions=new Map(), authRate={failures:0,until:0};
 const state=dataFile&&existsSync(dataFile)?JSON.parse(readFileSync(dataFile,'utf8')):undefined;
 const fleet=new Fleet(state,now);
 function persist(){if(!dataFile)return;mkdirSync(dirname(dataFile),{recursive:true});const tmp=dataFile+'.tmp';writeFileSync(tmp,JSON.stringify(fleet.state),{mode:0o600});renameSync(tmp,dataFile);}
 const server=createServer(async(req,res)=>{
   function send(code,data,type='application/json',extra={}){res.writeHead(code,{...headers,...extra,'Content-Type':type+'; charset=utf-8'});res.end(type==='application/json'?JSON.stringify(data):data)}
   try{
    const host=req.headers.host||'';if(!/^127\.0\.0\.1(?::\d{1,5})?$/.test(host)||req.socket.remoteAddress!=='127.0.0.1')fail(403,'loopback_only');
    if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//'))fail(400,'bad_path');
    const u=new URL(req.url,'http://'+host), method=req.method;
    if(method!=='GET'&&method!=='POST')fail(405,'bad_method');
    if(method==='POST'&&req.headers.origin!==u.origin)fail(403,'same_origin_only');
    const cookie=String(req.headers.cookie||'').match(/(?:^|;\s*)fleet_lab=([0-9a-f]{48})(?:;|$)/)?.[1];const ses=cookie?sessions.get(cookie):null;
    const role=ses&&ses.until>now()?ses.role:null;
    if(method==='GET'&&files.has(u.pathname)){const [path,mime]=files.get(u.pathname);return send(200,readFileSync(resolve(home,path)),mime)}
    if(method==='GET'&&['/','/console','/inventory','/claim'].includes(u.pathname)){
     return send(200,readFileSync(resolve(home,'public/index.html')),'text/html')
    }
    if(method==='POST'&&u.pathname==='/api/login'){
     if(authRate.until>now()&&authRate.failures>=8)fail(429,'login_rate');
     if(authRate.until<=now()){authRate.until=now()+60000;authRate.failures=0;}
     const {password:pw}=await body(req);
     const r=Object.entries(secrets).find(([,s])=>s&&eq(pw,s))?.[0];
     if(!r){authRate.failures++;fail(401,'wrong_password')}
     authRate.failures=0;const key=randomBytes(24).toString('hex');
     for(const [k,v] of sessions)if(v.until<=now())sessions.delete(k);if(sessions.size>=30)sessions.delete(sessions.keys().next().value);
     sessions.set(key,{role:r,until:now()+3600000});return send(200,{role:r},undefined,{'Set-Cookie':'fleet_lab='+key+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600'});
    }
    if(!role)fail(401,'login_required');
    if(method==='POST'&&u.pathname==='/api/logout'){sessions.delete(cookie);return send(200,{ok:true},undefined,{'Set-Cookie':'fleet_lab=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'})}
    if(method==='GET'&&u.pathname==='/api/fleet'){fleet.expire();return send(200,{...fleet.list(role),role})}
    if(method==='POST'&&u.pathname==='/api/enrollment'){
      const b=await body(req);fleet.expire();const e=fleet.create(role,b);persist();
      const link=u.origin+'/claim#t='+e.token;
      const png=await QRCode.toDataURL(link,{width:280,margin:3,errorCorrectionLevel:'M'});
      return send(201,{code:e.code,expires:e.expires,link,png});
    }
    if(method==='POST'&&u.pathname==='/api/enrollment/claim'){const id=fleet.claim(role,await body(req));persist();return send(201,id)}
    const m=u.pathname.match(/^\/api\/fleet\/(DEMO-\d{2})\/(heartbeat|ops|ack|dispense)$/);
    if(method==='POST'&&m){const b=await body(req);let out;
      if(m[2]==='heartbeat')out=fleet.heartbeat(role,m[1],b);
      if(m[2]==='ops')out=fleet.request(role,m[1],b);
      if(m[2]==='ack'){if(b.lose!==undefined&&typeof b.lose!=='boolean')fail(422,'bad_request');out=fleet.ack(role,m[1],b.opId,{lose:b.lose});}
      if(m[2]==='dispense')out=fleet.mockDispense(role,m[1]);
      persist();return send(m[2]==='ops'&&out.status==='pending'?202:200,out)
    }
    fail(404,'not_found');
   }catch(e){if(res.headersSent||res.destroyed)return;send(e.status||500,{error:e instanceof Fault?e.code:'internal_error'});}
 });
 return {server,fleet};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const password=process.env.FLEET_LAB_PASSWORD||randomBytes(12).toString('base64url'),operatorPassword=process.env.FLEET_LAB_OPERATOR_PASSWORD,viewerPassword=process.env.FLEET_LAB_VIEWER_PASSWORD;
 const {server}=createFleetLab({password,operatorPassword,viewerPassword,dataFile:resolve(home,'.lab-state','fleet.json')});
 const port=Number(process.env.FLEET_LAB_PORT||8787);
 server.listen(port,'127.0.0.1',()=>console.log('FleetConsole Lab http://127.0.0.1:'+server.address().port+'/console\nLocal admin password: '+password));
}
