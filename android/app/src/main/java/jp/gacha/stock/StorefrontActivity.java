package jp.gacha.stock;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;

/** Local storefront: the read-only transaction UI takes priority over promotions. */
public final class StorefrontActivity extends Activity implements TextureView.SurfaceTextureListener {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private TextView message;
    private TextureView video;
    private boolean active,prepared;
    private WallPlaylist.Frame current;

    private final Runnable refresh=new Runnable(){
        @Override public void run(){
            if(!active)return;
            tick();
            handler.postDelayed(this,100);
        }
    };

    private final EffectLatch latch=new EffectLatch();
    private int effect;
    private long effectAt;
    private volatile long effectStart;

    private void tick(){
        GachaService svc=GachaService.instance;
        StorefrontState.View screen=svc==null?StorefrontState.View.UNKNOWN:svc.storefrontView();
        WallPlaylist wall=svc==null?null:svc.wallPlaylist();
        long now=SystemClock.elapsedRealtime();
        int next=latch.update(screen);
        // Returning to this screen mid-transaction must not replay old effects.
        if(resumed){resumed=false;if(next!=EffectLatch.NONE){latch.finished();next=EffectLatch.NONE;}}
        if(next!=effect){
            releasePlayback();effect=next;effectAt=now;effectStart=-1;
            if(next!=EffectLatch.NONE)android.util.Log.i("GachaWall","effect "+next+" for "+screen);
        }
        WallPlaylist.Frame selected=null;
        int id=-1;
        if(effect!=EffectLatch.NONE&&wall!=null){
            id=effect;
            selected=current!=null?current:wall.frame(id);
            boolean done=effectStart>=0&&selected!=null&&now-effectStart>=selected.slot().duration();
            // No clip registered, or it never started: fall back to the text screen.
            if(done||(effectStart<0&&now-effectAt>3000)){
                android.util.Log.i("GachaWall","effect "+effect+(done?" done":" not playable"));
                latch.finished();effect=EffectLatch.NONE;selected=null;releasePlayback();
            }
        }else if(screen==StorefrontState.View.IDLE&&wall!=null){
            id=0;selected=wall.frame(0);
            if(selected!=null&&selected.equals(rejected)&&now-rejectedAt<15000)selected=wall.offlineFrame();
        }
        if(selected==null){
            releasePlayback();
            video.setVisibility(View.INVISIBLE);
        }else{
            video.setVisibility(View.VISIBLE);
            if(!selected.equals(current)&&video.isAvailable())begin(selected,wall,id);
        }
        boolean airing=prepared&&wallDecoder!=null&&selected!=null;
        message.setVisibility(airing?View.INVISIBLE:View.VISIBLE);
        String text;
        switch(screen){
            case IDLE: text="ガチャ受付中";break;
            case BUSY: text="取引中";break;
            case APPROVED: text="決済完了（筐体通知）";break;
            case DISPENSING: text="排出動作を確認中";break;
            case VERIFYING: text="排出を確認中";break;
            case REPORTED: text="筐体から排出判定を受信";break;
            case FAILED: text="排出エラー";break;
            default: text="筐体の状態を確認中";break;
        }
        if(!text.contentEquals(message.getText()))message.setText(text);
    }

    private void crop(){
        if(current==null)return;
        WallPlaylist.Slot s=current.slot();
        Matrix m=new Matrix();m.setScale(s.cols(),s.rows());
        m.postTranslate(-s.col()*(float)video.getWidth(),-s.row()*(float)video.getHeight());
        video.setTransform(m);
    }
    private WallPlaylist.Frame rejected;
    private WallDecoder wallDecoder;
    private long rejectedAt;
    private void begin(WallPlaylist.Frame frame,WallPlaylist wall,int id){
        if(frame.equals(rejected)&&SystemClock.elapsedRealtime()-rejectedAt<15000)return;
        releasePlayback();current=frame;crop();
        Surface surface=new Surface(video.getSurfaceTexture());
        WallDecoder.Listener listener=new WallDecoder.Listener(){
            @Override public void onFirstFrame(){
                if(active&&frame.equals(current)){
                    prepared=true;
                    if(id==0)wall.aired(frame);
                }
            }
            @Override public void onError(Exception e){
                android.util.Log.w("GachaWall","decoder error",e);
                if(frame.equals(current))reject(frame);
            }
        };
        long duration=frame.slot().duration();
        if(id==0){
            wallDecoder=new WallDecoder(frame.file(),surface,duration,true,()->wall.position(frame.slot()),listener);
        }else{
            // The effect clock starts when the decoder is ready to show the first frame.
            wallDecoder=new WallDecoder(frame.file(),surface,duration,false,()->{
                synchronized(StorefrontActivity.this){
                    if(effectStart<0)effectStart=SystemClock.elapsedRealtime();
                    return Math.min(SystemClock.elapsedRealtime()-effectStart,duration-1);
                }
            },listener);
        }
    }
    private void reject(WallPlaylist.Frame frame){rejected=frame;rejectedAt=SystemClock.elapsedRealtime();releasePlayback();}
    private void releasePlayback(){
        if(wallDecoder!=null){wallDecoder.stop();wallDecoder=null;}
        current=null;prepared=false;
    }
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout layout=new FrameLayout(this);
        layout.setBackgroundColor(0xff161c34);
        video=new TextureView(this);video.setSurfaceTextureListener(this);video.setVisibility(View.INVISIBLE);
        layout.addView(video,new FrameLayout.LayoutParams(-1,-1));
        message=new TextView(this);message.setGravity(Gravity.CENTER);message.setTextColor(Color.WHITE);message.setTextSize(34);
        layout.addView(message,new FrameLayout.LayoutParams(-1,-1));setContentView(layout);
    }
    private boolean resumed;
    @Override protected void onResume(){super.onResume();active=true;
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_FULLSCREEN
            |View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);resumed=true;handler.post(refresh);}
    @Override protected void onPause(){active=false;handler.removeCallbacks(refresh);releasePlayback();super.onPause();}
    @Override public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){}
    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){crop();}
    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture t){releasePlayback();return true;}
    @Override public void onSurfaceTextureUpdated(SurfaceTexture t){}
}
