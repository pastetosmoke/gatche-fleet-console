package jp.gacha.stock;

import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Surface;
import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.util.function.LongSupplier;

/**
 * Plays a wall loop frame by frame against the shared clock. The board's MediaPlayer can neither
 * seek exactly nor keep time, so each decoded frame is released when the group position reaches it.
 */
final class WallDecoder {
    interface Listener { void onFirstFrame(); void onError(Exception e); }
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Thread thread;
    private volatile boolean running=true;

    private final boolean loop;

    WallDecoder(File file,Surface surface,long durationMs,boolean loop,LongSupplier position,Listener listener) {
        this.loop=loop;
        thread=new Thread(()->{
            try{play(file,surface,durationMs,position,listener);}
            catch(Exception e){if(running)main.post(()->{if(running)listener.onError(e);});}
            finally{surface.release();}
        },"wall-decoder");
        thread.start();
    }

    void stop(){
        running=false;thread.interrupt();
        try{thread.join(1500);}catch(InterruptedException e){Thread.currentThread().interrupt();}
    }

    private void play(File file,Surface surface,long duration,LongSupplier position,Listener listener)throws Exception{
        MediaExtractor in=new MediaExtractor();
        MediaCodec codec=null;
        try(FileInputStream source=new FileInputStream(file)){
            in.setDataSource(source.getFD(),0,file.length());
            MediaFormat format=null;
            for(int i=0;i<in.getTrackCount()&&format==null;i++){
                MediaFormat f=in.getTrackFormat(i);
                if(f.getString(MediaFormat.KEY_MIME).startsWith("video/")){format=f;in.selectTrack(i);}
            }
            if(format==null)throw new IllegalStateException("no video track");
            codec=MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME));
            codec.configure(format,surface,null,0);
            codec.start();
            // Join at the current position: seek the file to the keyframe before it.
            long now=position.getAsLong();
            if(now<0)throw new IllegalStateException("no shared clock");
            in.seekTo(now*1000,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            boolean ended=false;
            long loops=0,shown=0,dropped=0,worst=0,report=SystemClock.elapsedRealtime();
            while(running){
                int i=ended?-1:codec.dequeueInputBuffer(5000);
                if(i>=0){
                    ByteBuffer buffer=codec.getInputBuffer(i);
                    int size=in.readSampleData(buffer,0);
                    if(size<0&&loop){
                        // Loop inside the file, without an end-of-stream or a decoder flush.
                        loops++;in.seekTo(0,MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                        size=in.readSampleData(buffer,0);
                        if(size<0)throw new IllegalStateException("empty video");
                    }
                    if(size<0){
                        // One-shot: flush the last frames and leave the final one on screen.
                        ended=true;
                        codec.queueInputBuffer(i,0,0,0,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                    }else{
                        codec.queueInputBuffer(i,0,size,loops*duration*1000+in.getSampleTime(),0);
                        in.advance();
                    }
                }
                int o=codec.dequeueOutputBuffer(info,5000);
                if(o<0)continue;
                if(info.size==0){codec.releaseOutputBuffer(o,false);continue;}
                long frame=(info.presentationTimeUs/1000)%duration, late;
                while(true){
                    long p=position.getAsLong();
                    if(p<0)throw new IllegalStateException("shared clock lost");
                    late=Math.floorMod(p-frame+duration/2,duration)-duration/2;
                    if(late>=-8||!running)break;
                    Thread.sleep(Math.min(-late-4,50));
                }
                boolean draw=late<=80;
                codec.releaseOutputBuffer(o,draw);
                if(!draw){dropped++;continue;}
                if(shown++==0){
                    if(loop)Log.i("GachaWall","joined at "+position.getAsLong()+"ms late "+late+"ms after "+(SystemClock.elapsedRealtime()-report)+"ms");
                    main.post(()->{if(running)listener.onFirstFrame();});
                }
                worst=Math.max(worst,late);
                if(SystemClock.elapsedRealtime()-report>=10000){
                    Log.i("GachaWall","shown "+shown+" dropped "+dropped+" late max "+worst+"ms");
                    report=SystemClock.elapsedRealtime();worst=0;
                }
            }
        }finally{
            if(codec!=null)codec.release();
            in.release();
        }
    }
}
