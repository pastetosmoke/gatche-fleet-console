package jp.gacha.stock;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import android.os.SystemClock;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/** Device-side integration test. Uses fake signed-poll data and an isolated app-private directory. */
public final class OfflineStandbyInstrumentation extends Instrumentation {
    private static final String HOST="fixture.invalid.workers.dev", CAB="M-40";
    private static final long TIME=1797900000000L;

    @Override public void onCreate(Bundle args){super.onCreate(args);start();}

    @Override public void onStart(){
        Bundle result=new Bundle();
        try{
            exercise();
            result.putString("stream","\nOFFLINE_STANDBY_PASS\n");
            finish(Activity.RESULT_OK,result);
        }catch(Throwable e){
            StringWriter out=new StringWriter();e.printStackTrace(new PrintWriter(out));
            result.putString("stream","\nOFFLINE_STANDBY_FAIL\n"+out);
            finish(Activity.RESULT_CANCELED,result);
        }
    }

    private static void check(boolean b,String message){if(!b)throw new AssertionError(message);}
    private static void until(BooleanSupplier ok)throws Exception{
        long end=SystemClock.elapsedRealtime()+8000;
        while(!ok.getAsBoolean()&&SystemClock.elapsedRealtime()<end)Thread.sleep(25);
        check(ok.getAsBoolean(),"condition did not become true");
    }

    private static JSONObject clip(long rev,long epoch,int col,byte[] data)throws Exception{
        StringBuilder sha=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(data))sha.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        return new JSONObject().put("cabinet",CAB).put("revision",rev).put("sha256",sha.toString())
            .put("bytes",data.length).put("epochMs",epoch).put("durationMs",3000)
            .put("cols",4).put("rows",3).put("col",col).put("row",2)
            .put("downloadPath","/device/v2/"+CAB+"/media/"+sha);
    }
    private static void poll(WallPlaylist wall,JSONObject j,boolean removed,JSONObject effects,long server,WallPlaylist.Fetch fetch){
        long now=SystemClock.elapsedRealtime();
        wall.observe(j,removed,effects,server,now,now,fetch);
    }

    private void exercise()throws Exception{
        File root=new File(getTargetContext().getCacheDir(),"offline-test-"+System.nanoTime());
        byte[] a="old standby".getBytes(StandardCharsets.UTF_8),
               b="new standby".getBytes(StandardCharsets.UTF_8),
               c="staged but never played".getBytes(StandardCharsets.UTF_8);
        JSONObject one=clip(1,TIME-1000,1,a),two=clip(2,TIME+40000,3,b),three=clip(3,TIME-500,2,c);
        JSONObject effects=new JSONObject().put("paymentApproved",one).put("dispensing",one);
        WallPlaylist first=new WallPlaylist(root,HOST,CAB);
        try{
            check(first.frame(0)==null,"empty cache shows no media");
            poll(first,one,false,effects,TIME,p->new ByteArrayInputStream(a));
            until(()->first.frame(0)!=null&&first.frame(1)!=null&&first.frame(2)!=null);
            check(first.offlineFrame()==null,"download alone isn't saved as played");
            first.aired(first.frame(0)); // the callback fired by StorefrontActivity on its first decoded frame
            until(()->first.offlineFrame()!=null);
            check(first.offlineFrame().slot().col()==1,"first layout");
            CountDownLatch downloaded=new CountDownLatch(1);
            poll(first,two,false,null,TIME,p->{downloaded.countDown();return new ByteArrayInputStream(b);});
            check(downloaded.await(8,TimeUnit.SECONDS),"future media download");
            check(first.frame(0).slot().asset().revision()==1,"future epoch keeps prior visual");
        }finally{first.stop();}

        WallPlaylist reboot=new WallPlaylist(root,HOST,CAB);
        try{
            until(()->reboot.frame(0)!=null); // no poll, clock sample or effects
            check(reboot.frame(0).slot().asset().revision()==1,"reboot restores last on-air revision");
            check(reboot.frame(0).slot().cols()==4&&reboot.frame(0).slot().rows()==3&&
                  reboot.frame(0).slot().row()==2&&reboot.frame(0).slot().col()==1,"reboot restores crop");
            long phase=reboot.position(reboot.frame(0).slot());
            check(phase>=0&&phase<3000,"offline phase");
            check(reboot.frame(1)==null&&reboot.frame(2)==null,"no payment/dispense after reboot");
            poll(reboot,two,false,null,TIME+41500,p->new ByteArrayInputStream(b));
            until(()->reboot.frame(0)!=null&&reboot.frame(0).slot().asset().revision()==2);
            phase=reboot.position(reboot.frame(0).slot());
            check(phase>=1500&&phase<2900,"online clock takes over");
            reboot.aired(reboot.frame(0));
            until(()->reboot.offlineFrame().slot().asset().revision()==2);
            poll(reboot,three,false,null,TIME+41500,p->new ByteArrayInputStream(c));
            until(()->reboot.frame(0)!=null&&reboot.frame(0).slot().asset().revision()==3);
        }finally{reboot.stop();}

        WallPlaylist again=new WallPlaylist(root,HOST,CAB);
        try{
            until(()->again.frame(0)!=null);
            check(again.frame(0).slot().asset().revision()==2,"unplayed newer download did not overwrite active");
            File snapshot=again.frame(0).file();
            poll(again,null,true,null,TIME+41500,p->{throw new AssertionError("unexpected fetch");});
            check(again.frame(0)==null,"explicit signed removal takes effect immediately");
            until(()->!snapshot.exists());
        }finally{again.stop();}
        WallPlaylist removed=new WallPlaylist(root,HOST,CAB);
        try{
            // Wait behind a real download while the independent storage thread reads the now-empty snapshot.
            Thread.sleep(300);
            check(removed.frame(0)==null,"removed standby stays removed across reboot");
        }finally{removed.stop();}
    }
}
