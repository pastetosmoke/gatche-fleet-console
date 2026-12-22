package jp.gacha.stock;

import android.os.SystemClock;
import org.json.JSONObject;
import java.io.*;
import java.util.concurrent.ExecutorService;

final class WallPlaylist {
    record Slot(SignageCache.Asset asset,long epoch,long duration,int cols,int rows,int col,int row,String path) {}
    record Frame(Slot slot,File file) {}
    interface Fetch { InputStream open(String path) throws Exception; }
    private final String cabinet;
    private final SignageCache[] cache;
    private final WallTiming clock=new WallTiming();
    private final ExecutorService download=new java.util.concurrent.ThreadPoolExecutor(1,1,0,
            java.util.concurrent.TimeUnit.MILLISECONDS,new java.util.concurrent.ArrayBlockingQueue<>(6));
    private final java.util.concurrent.atomic.AtomicReferenceArray<Slot> slots=new java.util.concurrent.atomic.AtomicReferenceArray<>(3);
    private final WallStandby standby;
    private final ExecutorService disk=java.util.concurrent.Executors.newSingleThreadExecutor();
    private final long bootElapsed=SystemClock.elapsedRealtime(), bootWall=System.currentTimeMillis();
    private volatile Frame lastGood;
    private volatile boolean standbyCleared;
    private Slot saving;
    // All clear/save requests are serialized; generation prevents a late task from reviving the UI.
    private long generation;
    private volatile boolean closed;
    private final long[] retryAfter=new long[3];

    WallPlaylist(File privateDir,String host,String cabinet)throws IOException{
        this.cabinet=cabinet;cache=new SignageCache[3];
        for(int i=0;i<3;i++)cache[i]=new SignageCache(new File(privateDir,"wall-cache-"+i),cabinet);
        standby=new WallStandby(privateDir,host,cabinet);
        disk.execute(()->{
            try{
                Slot s=parse(standby.manifest(),false);
                File f=s==null?null:standby.restore(s);
                synchronized(this){if(!closed&&generation==0&&f!=null)lastGood=new Frame(s,f);}
            }catch(Exception ignored){/* First boot or invalid snapshot: wait for a live assignment. */}
        });
    }
    synchronized void stop(){
        closed=true;
        for(int i=0;i<3;i++)slots.set(i,null);
        download.shutdownNow();
        disk.shutdown();
    }
    private Slot parse(JSONObject j,boolean effect){
        if(j==null||!cabinet.equals(j.optString("cabinet")))return null;
        long rev=j.optLong("revision",-1),bytes=j.optLong("bytes",-1),epoch=j.optLong("epochMs",-1),duration=j.optLong("durationMs",-1);
        int cols=j.optInt("cols",-1), rows=j.optInt("rows",-1), col=j.optInt("col",-1), row=j.optInt("row",-1);
        if(effect){cols=rows=1;col=row=0;epoch=0;}
        String hash=j.optString("sha256"),path=j.optString("downloadPath");
        if(rev<=0||bytes<=0||bytes>64L*1024*1024||!hash.matches("[a-f0-9]{64}")||
            (!effect&&(epoch<1500000000000L||epoch>4200000000000L))||duration<(effect?100:1000)||duration>(effect?120000:3600000)||
            cols<1||rows<1||cols>8||rows>8||cols*rows>32||col<0||row<0||col>=cols||row>=rows||
            !path.equals("/device/v2/"+cabinet+"/media/"+hash))return null;
        return new Slot(new SignageCache.Asset(cabinet,rev,hash,bytes),epoch,duration,cols,rows,col,row,path);
    }
    synchronized void observe(JSONObject data,boolean removed,JSONObject effects,long server,long before,long after,Fetch fetch){
        if(closed)return;
        long shift=clock.shift(before,after,server);
        clock.sample(before,after,server);
        android.util.Log.i("GachaWall","clock rtt "+(after-before)+"ms shift "+shift+"ms");
        Slot next=parse(data,false);
        if(removed){
            slots.set(0,null);
            if(!standbyCleared){
                standbyCleared=true;lastGood=null;saving=null;generation++;
                disk.execute(standby::clear);
            }
        }else if(next!=null){
            standbyCleared=false;
            Frame prior=lastGood;
            if(prior==null||next.asset().revision()>=prior.slot().asset().revision())observeSlot(0,next,after,fetch);
        }
        observeSlot(1,parse(effects==null?null:effects.optJSONObject("paymentApproved"),true),after,fetch);
        observeSlot(2,parse(effects==null?null:effects.optJSONObject("dispensing"),true),after,fetch);
    }
    private void observeSlot(int i,Slot next,long after,Fetch fetch){
        Slot old=slots.get(i);
        if(next==null){slots.set(i,null);return;}
        if(old!=null&&next.asset().revision()<old.asset().revision())return;
        if(next.equals(old)&&after<retryAfter[i])return;
        slots.set(i,next);
        retryAfter[i]=after+30000;
        try{download.execute(()->{
            if(closed||!next.equals(slots.get(i)))return;
            try{
                if(cache[i].selected(next.asset())!=null)return;
                try(InputStream body=fetch.open(next.path())){
                    if(!closed&&next.equals(slots.get(i)))cache[i].install(next.asset(),body);
                }
            }catch(Exception e){/* Partial media remains inactive. Retry on a later heartbeat. */}
        });}catch(java.util.concurrent.RejectedExecutionException ignored){}
    }
    Frame frame(int i){
        if(closed)return null;
        Slot s=slots.get(i);
        Frame fallback=i==0?offlineFrame():null;
        if(s!=null&&(i!=0||(fallback!=null&&s.equals(fallback.slot()))||
                clock.position(SystemClock.elapsedRealtime(),s.epoch(),s.duration())>=0)){
            try{
                File f=cache[i].selected(s.asset());
                if(f!=null)return new Frame(s,f);
            }catch(IOException ignored){}
        }
        return fallback;
    }

    Frame offlineFrame(){
        Frame f=lastGood;
        return closed||standbyCleared||f==null||!f.file().isFile()?null:f;
    }

    /** Only a standby frame actually decoded to the display may replace the last-good snapshot. */
    synchronized void aired(Frame frame){
        Slot s=frame.slot();
        Frame prior=lastGood;
        if(closed||standbyCleared||!s.equals(slots.get(0))||s.equals(saving)||
                (prior!=null&&s.equals(prior.slot())))return;
        saving=s;
        long acceptedGeneration=generation;
        disk.execute(()->{
            try{
                synchronized(this){if(acceptedGeneration!=generation)return;}
                File f=standby.save(frame);
                synchronized(this){if(acceptedGeneration==generation)lastGood=new Frame(s,f);}
                android.util.Log.i("GachaWall","saved standby revision "+s.asset().revision());
            }catch(Exception e){android.util.Log.w("GachaWall","could not save offline standby",e);}
            finally{synchronized(this){if(s.equals(saving)&&acceptedGeneration==generation)saving=null;}}
        });
    }

    long position(Slot s){
        long now=SystemClock.elapsedRealtime();
        long synced=clock.continuingPosition(now,s.epoch(),s.duration());
        if(synced>=0)return synced;
        // After an offline cold boot, anchor to the device RTC once; never depend on it ticking smoothly.
        long wall=bootWall+now-bootElapsed;
        return wall>=s.epoch()&&wall<=4200000000000L?(wall-s.epoch())%s.duration():(now-bootElapsed)%s.duration();
    }
}
