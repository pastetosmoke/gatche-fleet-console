package jp.gacha.stock;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.media.MediaPlayer;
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
import java.io.FileInputStream;

/** Local storefront: the read-only transaction UI takes priority over promotions. */
public final class StorefrontActivity extends Activity implements TextureView.SurfaceTextureListener {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private TextView message;
    private TextureView video;
    private boolean active,prepared;
    private MediaPlayer player;
    private WallPlaylist.Frame current;
    private long lastSeek=-1, sceneAt=-1;
    private boolean effectFinished;
    private StorefrontState.View lastScene=StorefrontState.View.UNKNOWN;
    private static int slotId(StorefrontState.View v){
        return v==StorefrontState.View.IDLE?0:v==StorefrontState.View.APPROVED?1:v==StorefrontState.View.DISPENSING?2:-1;
    }

    private final Runnable refresh=new Runnable(){
        @Override public void run(){
            if(!active)return;
            tick();
            handler.postDelayed(this,200);
        }
    };

    private void tick(){
        GachaService svc=GachaService.instance;
        StorefrontState.View screen=svc==null?StorefrontState.View.UNKNOWN:svc.storefrontView();
        WallPlaylist wall=svc==null?null:svc.wallPlaylist();
        long now=SystemClock.elapsedRealtime();
        if(screen!=lastScene){
            releasePlayback();lastScene=screen;sceneAt=now;effectFinished=false;
            if(screen==StorefrontState.View.APPROVED||screen==StorefrontState.View.DISPENSING){
                // Returning to this screen mid-transaction must not restart old effects.
                if(suppressEffectsOnFirstFrame)effectFinished=true;
            }
        }
        suppressEffectsOnFirstFrame=false;
        int id=slotId(screen);
        WallPlaylist.Frame selected=id>=0&&wall!=null&&!effectFinished?wall.frame(id):null;
        if(id>0&&player==null&&now-sceneAt>1800)selected=null;
        if(selected==null){
            releasePlayback();
            video.setVisibility(View.INVISIBLE);
        }else{
            video.setVisibility(View.VISIBLE);
            if(!selected.equals(current)&&video.isAvailable())begin(selected,wall,id);
            if(id==0&&prepared&&player!=null){
                long desired=wall.position(selected.slot());
                if(desired<0){releasePlayback();video.setVisibility(View.INVISIBLE);}
                else try{
                    if(now-lastSeek>=2200&&WallTiming.drift(player.getCurrentPosition(),desired,selected.slot().duration())>220){
                        seek(player,desired);lastSeek=now;
                    }
                }catch(IllegalStateException e){releasePlayback();}
            }
        }
        boolean airing=prepared&&player!=null&&selected!=null;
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

    private static void seek(MediaPlayer p,long desired){
        if(Build.VERSION.SDK_INT>=26)p.seekTo(desired,MediaPlayer.SEEK_CLOSEST);
        else p.seekTo((int)desired);
    }
    private void crop(){
        if(current==null)return;
        WallPlaylist.Slot s=current.slot();
        Matrix m=new Matrix();m.setScale(s.cols(),s.rows());
        m.postTranslate(-s.col()*(float)video.getWidth(),-s.row()*(float)video.getHeight());
        video.setTransform(m);
    }
    private WallPlaylist.Frame rejected;
    private long rejectedAt;
    private void begin(WallPlaylist.Frame frame,WallPlaylist wall,int id){
        if(frame.equals(rejected)&&SystemClock.elapsedRealtime()-rejectedAt<15000)return;
        releasePlayback();current=frame;crop();
        Surface surface=new Surface(video.getSurfaceTexture());
        try(FileInputStream file=new FileInputStream(frame.file())){
            final MediaPlayer decoder=new MediaPlayer();player=decoder;
            decoder.setSurface(surface);
            decoder.setDataSource(file.getFD());
            decoder.setVolume(0f,0f);
            decoder.setLooping(id==0);
            decoder.setOnCompletionListener(v->{if(player==v&&id>0){effectFinished=true;releasePlayback();}});
            decoder.setOnErrorListener((v,a,e)->{if(player==v)reject(frame);return true;});
            decoder.setOnPreparedListener(v->{
                if(!active||player!=v)return;
                GachaService svc=GachaService.instance;
                long desired=id==0?wall.position(frame.slot()):0;
                if(svc==null||slotId(svc.storefrontView())!=id||!frame.equals(wall.frame(id))||desired<0){releasePlayback();return;}
                if(Math.abs(v.getDuration()-frame.slot().duration())>250){reject(frame);return;}
                if(id>0){v.start();prepared=true;return;}
                v.setOnSeekCompleteListener(p->{
                    if(active&&player==p&&!prepared){
                        GachaService s=GachaService.instance;
                        if(s==null||slotId(s.storefrontView())!=id||!frame.equals(wall.frame(id))){releasePlayback();return;}
                        p.start();prepared=true;lastSeek=SystemClock.elapsedRealtime();
                    }
                });
                seek(v,desired);
            });
            decoder.prepareAsync();
        }catch(Exception e){reject(frame);}finally{surface.release();}
    }
    private void reject(WallPlaylist.Frame frame){rejected=frame;rejectedAt=SystemClock.elapsedRealtime();releasePlayback();}
    private void releasePlayback(){if(player!=null){player.release();player=null;}current=null;prepared=false;}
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
    private boolean suppressEffectsOnFirstFrame;
    @Override protected void onResume(){super.onResume();active=true;suppressEffectsOnFirstFrame=true;handler.post(refresh);}
    @Override protected void onPause(){active=false;handler.removeCallbacks(refresh);releasePlayback();super.onPause();}
    @Override public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){}
    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){crop();}
    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture t){releasePlayback();return true;}
    @Override public void onSurfaceTextureUpdated(SurfaceTexture t){}
}
