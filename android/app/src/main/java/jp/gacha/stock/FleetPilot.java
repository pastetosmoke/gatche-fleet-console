package jp.gacha.stock;

import android.content.SharedPreferences;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.concurrent.*;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/** Test-cabinet outbound-only Fleet bridge. No listener or arbitrary command surface. */
final class FleetPilot {
    private static final String ALIAS="test-gacha-fleet-p256-v1";
    private static final Pattern HOST=Pattern.compile("[a-z0-9-]+\\.[a-z0-9-]+\\.workers\\.dev");
    private static final Pattern PROOF=Pattern.compile("[A-Za-z0-9_-]{32,96}");
    private static final Pattern ETV=Pattern.compile("(?m)^\\s*mCurrentFocus=Window\\{[^\\r\\n]*?\\bu\\d+\\s+com\\.ys\\.etv/");
    private static final String[] FIELDS={"fw","ram","display","valid","sale","gate","boot","mono","keys","capture","stock","counted","ready","paused","pending","audit","reconcile","storage","sold","credit","keysSent","hidAuto","doneMs","menu","uptime","led_diag"};
    private static final Pattern COMMAND_ID=Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private static final String[] EVENT_NUMBERS={"phone","boot","seq","mono","ms","stock","sold"};
    private static final Pattern EVENT_TOKEN=Pattern.compile("[a-zA-Z0-9_]{1,32}");
    private static final SecureRandom RAND=new SecureRandom();
    private final GachaService svc;
    private final ScheduledExecutorService timeouts=Executors.newSingleThreadScheduledExecutor();
    private final Thread worker;
    private final SharedPreferences p;
    private volatile boolean running=true;
    private final URL base;
    private final String reg;
    private final String devicePath;
    private final String deviceAlias;
    private final boolean readOnly;
    private final WallPlaylist wall;
    private boolean claimed;
    private volatile boolean signageOnly;
    private JSONObject result;

    private FleetPilot(GachaService service, URL url, String code, String cabinet) {
        svc=service;base=url;reg=code;
        readOnly=cabinet!=null;
        WallPlaylist playlist=null;
        if(readOnly)try {playlist=new WallPlaylist(svc.getFilesDir(),url.getHost(),cabinet);}catch(IOException ignored){}
        wall=playlist;
        devicePath=cabinet==null?"/device/v1/":"/device/v2/"+cabinet+"/";
        deviceAlias=cabinet==null?ALIAS:ALIAS+"-"+cabinet;
        p=svc.getSharedPreferences("fleet-pilot",0);
        worker=new Thread(this::loop,"FleetPilot");
        worker.setDaemon(true);
        worker.start();
    }

    static FleetPilot start(GachaService app) {
        try (InputStream f=new FileInputStream(new File(app.getFilesDir(),"fleet-pilot.json"))) {
            JSONObject c=new JSONObject(new String(limited(f,1024),StandardCharsets.UTF_8));
            URL u=new URL(c.getString("url")); String code=c.getString("code");
            if (!"https".equals(u.getProtocol())||!HOST.matcher(u.getHost()).matches()||
                (u.getPort()!=-1&&u.getPort()!=443)||u.getUserInfo()!=null||u.getQuery()!=null||u.getRef()!=null||
                !(u.getPath().isEmpty()||"/".equals(u.getPath()))||!PROOF.matcher(code).matches()) return null;
            String cabinet=null;
            if(c.has("cabinet")) {
                cabinet=c.getString("cabinet");
                if(!cabinet.matches("M-(?:0[2-9]|[1-9]\\d{1,3})"))return null;
            }
            FleetPilot pilot=new FleetPilot(app,u,code,cabinet);
            // Opt-in for screens without an ESP; only read-only cabinets can use it.
            pilot.signageOnly=cabinet!=null&&c.optBoolean("signageOnly",false);
            return pilot;
        } catch(Exception e) { return null; }
    }

    boolean signageOnly(){return signageOnly;}
    void stop() {running=false;worker.interrupt();timeouts.shutdownNow();if(wall!=null)wall.stop();}
    WallPlaylist wall(){return wall;}

    private KeyStore loadKeys() throws Exception {
        KeyStore k=KeyStore.getInstance("AndroidKeyStore");
        k.load(null);
        if(!k.containsAlias(deviceAlias)){
            KeyPairGenerator g=KeyPairGenerator.getInstance("EC","AndroidKeyStore");
            g.initialize(new KeyGenParameterSpec.Builder(deviceAlias,KeyProperties.PURPOSE_SIGN|KeyProperties.PURPOSE_VERIFY)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256).build());
            g.generateKeyPair();
        }
        return k;
    }
    private static String b64(byte[] b){return Base64.encodeToString(b,Base64.NO_WRAP);}
    private static String hex(byte[] b){
        StringBuilder s=new StringBuilder(b.length*2);char[] h="0123456789abcdef".toCharArray();
        for(byte x:b){s.append(h[(x&255)>>>4]);s.append(h[x&15]);}return s.toString();
    }
    private static byte[] limited(InputStream in,int max)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] b=new byte[4096];int n;
        while((n=in.read(b))!=-1){
            if(out.size()+n>max)throw new IOException("limit");
            out.write(b,0,n);
        }
        return out.toByteArray();
    }
    private long sentAt; // worker thread only
    private JSONObject push(String path,JSONObject obj,PrivateKey key,boolean claim)throws Exception{
        byte[] data=obj.toString().getBytes(StandardCharsets.UTF_8);
        if(data.length>2700000)throw new IOException("limit");
        byte[] b=new byte[16];RAND.nextBytes(b);
        String nonce=hex(b), now=Long.toString(System.currentTimeMillis());
        String msg="fleet-pilot-v1\n"+base.getHost()+"\n"+path+"\n"+now+"\n"+nonce+"\n"+hex(MessageDigest.getInstance("SHA-256").digest(data));
        Signature sig=Signature.getInstance("SHA256withECDSA");
        sig.initSign(key);sig.update(msg.getBytes(StandardCharsets.UTF_8));
        HttpsURLConnection c=(HttpsURLConnection)new URL(base,path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(4500);c.setReadTimeout(6000);
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("User-Agent","GachaStock-FleetPilot/0.6 (Android test cabinet)");
            c.setRequestProperty("X-Fleet-Time",now);
            c.setRequestProperty("X-Fleet-Nonce",nonce);
            c.setRequestProperty("X-Fleet-Signature",b64(sig.sign()));
            if(claim)c.setRequestProperty("X-Fleet-Registration",reg);
            c.setFixedLengthStreamingMode(data.length);
            // Time the exchange from here: connection setup only delays the way up and would skew the shared clock.
            c.connect();
            sentAt=SystemClock.elapsedRealtime();
            try(OutputStream out=c.getOutputStream()){out.write(data);}
            int code=c.getResponseCode();
            if(code!=200){if(code==410)running=false;if(code==401&&!claim)claimed=false;throw new IOException("Cloudflare HTTP "+code);}
            try(InputStream in=c.getInputStream()){
                return new JSONObject(new String(limited(in,8192),StandardCharsets.UTF_8));
            }
        }finally{c.disconnect();}
    }
    private InputStream fetchWall(String path,PrivateKey key)throws Exception{
        byte[] empty=new byte[0], nonce=new byte[16];
        RAND.nextBytes(nonce);
        String n=hex(nonce),time=Long.toString(System.currentTimeMillis());
        String msg="fleet-pilot-v1\n"+base.getHost()+"\n"+path+"\n"+time+"\n"+n+"\n"+hex(MessageDigest.getInstance("SHA-256").digest(empty));
        Signature proof=Signature.getInstance("SHA256withECDSA");proof.initSign(key);proof.update(msg.getBytes(StandardCharsets.UTF_8));
        final HttpsURLConnection c=(HttpsURLConnection)new URL(base,path).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(7000);
        c.setRequestProperty("X-Fleet-Time",time);c.setRequestProperty("X-Fleet-Nonce",n);
        c.setRequestProperty("X-Fleet-Signature",b64(proof.sign()));
        try{
            if(c.getResponseCode()!=200||!"video/mp4".equals(c.getContentType()))throw new IOException("media unavailable");
            return new FilterInputStream(c.getInputStream()) {
                @Override public void close()throws IOException {try{super.close();}finally{c.disconnect();}}
            };
        }catch(Exception e){c.disconnect();throw e;}
    }
    private JSONObject state()throws Exception{
        JSONObject out=new JSONObject(), s=svc.snapshot(), st=s.optJSONObject("status");
        long age=s.optLong("statusAgeMs",-1);
        boolean valid=st!=null&&age>=0&&age<5000;
        out.put("connected",valid).put("age",age);
        if(readOnly){
            if(valid){
                JSONObject data=new JSONObject();
                for(String k:new String[]{"fw","stock","counted","display","ram","valid","boot","mono"})
                    if(st.has(k))data.put(k,st.get(k));
                out.put("status",data);
            }
            return out;
        }
        out.put("capabilities",new JSONObject().put("hidAuto",valid&&svc.fleetHidAutoCapable())
            .put("stock",valid&&svc.fleetCommandCapable("stock")).put("pause",valid&&svc.fleetCommandCapable("pause"))
            .put("done",valid&&svc.fleetCommandCapable("done")).put("events",true).put("configRead",valid));
        out.put("deviceEvents",deviceEvents());
        if(valid){
            JSONObject data=new JSONObject();
            for(String k:FIELDS)if(st.has(k))data.put(k,st.get(k));
            out.put("status",data);
        }
        return out;
    }
    private JSONArray deviceEvents()throws Exception{
        // Keep device history separate from request acknowledgements. Do not export LAN callers,
        // arbitrary command arguments, webhook configuration, or raw event detail.
        JSONArray in=svc.eventsJson(100), out=new JSONArray();
        for(int i=0;i<in.length()&&out.length()<50;i++){
            JSONObject e=in.optJSONObject(i);
            if(e==null)continue;
            String t=e.optString("t");
            if(!"ev".equals(t)&&!"res".equals(t))continue;
            JSONObject clean=new JSONObject().put("t",t);
            for(String k:EVENT_NUMBERS){
                Object v=e.opt(k);
                if(v instanceof Integer||v instanceof Long){
                    long n=((Number)v).longValue();
                    if(n>=0&&n<=9007199254740991L)clean.put(k,n);
                }
            }
            for(String k:new String[]{"ev","cmd","r"}){
                Object v=e.opt(k);
                if(v instanceof String&&EVENT_TOKEN.matcher((String)v).matches())clean.put(k,v);
            }
            if("stock_set".equals(clean.optString("ev"))){
                String detail=e.optString("detail");
                if("ADD".equals(detail)||"COUNT".equals(detail)||"RECONCILE".equals(detail))clean.put("detail",detail);
            }
            if(clean.has("ev")||clean.has("cmd"))out.put(clean);
        }
        return out;
    }

    private String reserveCommand(String id){
        // Persist before dispatch; retaining 32 ids avoids replay after another command or restart.
        String previous=p.getString("recent-ids","");
        if(id.equals(p.getString("last-id","")))return "expired";
        StringBuilder saved=new StringBuilder(id);
        int accepted=1;
        for(String old:previous.split(",")){
            if(id.equals(old))return "expired";
            if(accepted<32&&COMMAND_ID.matcher(old).matches()){saved.append(',').append(old);accepted++;}
        }
        return p.edit().putString("last-id",id).putString("recent-ids",saved.toString()).commit()?null:"usb_failed";
    }

    private byte[] osRead(String cmd,int max)throws Exception{
        // Static read-only commands on the existing test board. No caller-supplied strings.
        String[] argv;
        if ("screencap -p".equals(cmd)) argv = new String[]{"/system/xbin/su","0","/system/bin/screencap","-p"};
        else if ("dumpsys window windows".equals(cmd)) argv = new String[]{"/system/xbin/su","0","/system/bin/dumpsys","window","windows"};
        else throw new IOException("unsupported local operation");
        Process r=new ProcessBuilder(argv).start();
        ScheduledFuture<?> t=timeouts.schedule(r::destroyForcibly,4,TimeUnit.SECONDS);
        try(InputStream in=r.getInputStream()){
            byte[] out=limited(in,max);
            if(!r.waitFor(1,TimeUnit.SECONDS)||r.exitValue()!=0)throw new IOException("screen unavailable");
            return out;
        }finally{t.cancel(false);r.destroy();}
    }
    private boolean etvFront()throws Exception{
        return ETV.matcher(new String(osRead("dumpsys window windows",600000),StandardCharsets.UTF_8)).find();
    }
    private JSONObject apply(JSONObject c,long serverTime,long requestStarted)throws Exception{
        // Additional cabinets never execute cloud commands, even if a server sends one.
        if(readOnly)return null;
        String id=c.optString("id"), kind=c.optString("kind");
        if(!COMMAND_ID.matcher(id).matches())return null;
        JSONObject r=new JSONObject().put("id",id);
        long remain=c.optLong("expiresAt")-serverTime-(SystemClock.elapsedRealtime()-requestStarted);
        if(remain<=0||remain>9000)return r.put("result","expired");
        String replay=reserveCommand(id);
        if(replay!=null)return r.put("result",replay);
        if("screen".equals(kind)){
            try{
                if(!etvFront())return r.put("result","screen_failed");
                byte[] bytes=osRead("screencap -p",2000000);
                if(bytes.length<45||bytes[0]!=(byte)137||!etvFront())return r.put("result","screen_failed");
                return r.put("result","screen_captured").put("png",b64(bytes));
            }catch(Exception e){return r.put("result","screen_failed");}
        }
        if("hidauto".equals(kind)){
            return r.put("result",svc.sendFleetHidAuto(c.opt("enabled"))?"usb_sent":"usb_failed");
        }
        if("stock".equals(kind)||"pause".equals(kind)||"done".equals(kind)){
            return r.put("result",svc.sendFleetCommand(kind,c));
        }
        String k=c.optString("key");String cmd=null;
        if("key".equals(kind)&&k.matches("[1-4]"))cmd="KEY "+k;
        if("press".equals(kind)){
            int key="ok".equals(k)?1:"minus".equals(k)?2:"plus".equals(k)?3:"back".equals(k)?4:0;
            int ms=c.optInt("ms",-1);
            if(key!=0&&ms>=20&&ms<=3000)cmd="PRESS "+key+" "+ms;
        }
        return r.put("result",cmd!=null&&svc.sendCommand(cmd,"Cloudflare")==null?"usb_sent":"usb_failed");
    }
    private void loop(){
        long delay=0;
        while(running){
            try{
                if(delay>0)Thread.sleep(delay);
                if(!running)return;
                KeyStore k=loadKeys();
                PrivateKey priv=(PrivateKey)k.getKey(deviceAlias,null);
                if(!claimed){
                    String pk=b64(k.getCertificate(deviceAlias).getPublicKey().getEncoded());
                    claimed=push(devicePath+"claim",new JSONObject().put("pub",pk),priv,true).optBoolean("ok");
                    if(!claimed)throw new IOException("enrollment failed");
                }
                JSONObject msg=new JSONObject().put("state",state());
                if(result!=null)msg.put("result",result);
                long started=SystemClock.elapsedRealtime();
                JSONObject response=push(devicePath+"messages",msg,priv,false);
                result=null;
                if(wall!=null)wall.observe(response.optJSONObject("signage"),response.has("signage")&&response.isNull("signage"),response.optJSONObject("effects"),response.optLong("serverTime"),sentAt,SystemClock.elapsedRealtime(),path->fetchWall(path,priv));
                if(!readOnly){
                    JSONObject cmd=response.optJSONObject("command");
                    if(cmd!=null)result=apply(cmd,response.optLong("serverTime"),started);
                }
                delay=result!=null?250:signageOnly?30000:4000;
            }catch(InterruptedException e){if(!running)return;delay=12000;}
             catch(Exception e){delay=12000;}
        }
    }
}

