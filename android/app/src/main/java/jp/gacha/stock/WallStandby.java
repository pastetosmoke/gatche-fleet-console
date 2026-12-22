package jp.gacha.stock;

import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** A separate last-good snapshot: staging a newer download never evicts what was on air. */
final class WallStandby {
    private final File root;
    private final AtomicFile pointer;

    WallStandby(File privateDir,String host,String cabinet){
        root=new File(new File(new File(privateDir,"wall-standby"),host),cabinet);
        pointer=new AtomicFile(new File(root,"active.json"));
    }

    JSONObject manifest() throws Exception {
        try(FileInputStream in=pointer.openRead()){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] b=new byte[1024];int n;
            while((n=in.read(b))!=-1){
                if(out.size()+n>2048)throw new IOException("standby metadata too large");
                out.write(b,0,n);
            }
            return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
        }
    }

    private File blob(WallPlaylist.Slot slot){return new File(root,slot.asset().sha256()+".mp4");}
    File restore(WallPlaylist.Slot slot) throws IOException{
        File f=blob(slot);
        return SignageCache.matches(f,slot.asset().bytes(),slot.asset().sha256())?f:null;
    }

    File save(WallPlaylist.Frame frame) throws Exception {
        WallPlaylist.Slot s=frame.slot();
        if(!root.isDirectory()&&!root.mkdirs())throw new IOException("standby directory");
        File target=blob(s);
        if(restore(s)==null){
            File tmp=File.createTempFile("standby-", ".part",root);
            try{
                try(FileInputStream in=new FileInputStream(frame.file());FileOutputStream out=new FileOutputStream(tmp)){
                    if(!SignageCache.verify(in,out,s.asset().bytes(),s.asset().sha256()))throw new IOException("invalid standby media");
                    out.getFD().sync();
                }
                SignageCache.replace(tmp,target);
            }finally{tmp.delete();}
        }
        JSONObject j=new JSONObject().put("cabinet",s.asset().cabinet()).put("revision",s.asset().revision())
                .put("bytes",s.asset().bytes()).put("sha256",s.asset().sha256()).put("epochMs",s.epoch())
                .put("durationMs",s.duration()).put("cols",s.cols()).put("rows",s.rows())
                .put("col",s.col()).put("row",s.row()).put("downloadPath",s.path());
        FileOutputStream f=pointer.startWrite();
        try{f.write(j.toString().getBytes(StandardCharsets.UTF_8));pointer.finishWrite(f);}
        catch(IOException|RuntimeException e){pointer.failWrite(f);throw e;}
        JSONObject written=manifest();
        if(!j.toString().equals(written.toString()))
            throw new IOException("standby metadata was not committed");
        prune(target);
        return target;
    }

    void clear(){pointer.delete();prune(null);}
    private void prune(File keep){
        File[] old=root.listFiles((d,n)->n.matches("[a-f0-9]{64}\\.mp4|standby-.*\\.part"));
        if(old!=null)for(File f:old)if(!f.equals(keep))f.delete();
    }
}
