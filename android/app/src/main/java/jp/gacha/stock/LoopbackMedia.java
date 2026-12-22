package jp.gacha.stock;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Locale;

/** Serves one verified cache file to this device's own player. Loopback only, random path. */
final class LoopbackMedia implements Closeable {
    private final ServerSocket server;
    private final File file;
    private final String path="/"+Long.toHexString(new SecureRandom().nextLong())+Long.toHexString(new SecureRandom().nextLong());

    LoopbackMedia(File file) throws IOException {
        this.file=file;
        server=new ServerSocket(0,4,InetAddress.getByName("127.0.0.1"));
        Thread t=new Thread(()->{
            while(!server.isClosed()){
                try{
                    Socket s=server.accept();
                    Thread c=new Thread(()->serve(s),"wall-media-client");c.setDaemon(true);c.start();
                }catch(IOException e){return;}
            }
        },"wall-media");
        t.setDaemon(true);t.start();
    }
    String url(){return "http://127.0.0.1:"+server.getLocalPort()+path;}

    private void serve(Socket socket){
        try(Socket s=socket;RandomAccessFile in=new RandomAccessFile(file,"r")){
            s.setSoTimeout(10000);
            BufferedReader r=new BufferedReader(new InputStreamReader(s.getInputStream(),StandardCharsets.US_ASCII));
            String first=r.readLine(),line;
            if(first==null)return;
            long length=in.length(),from=0,to=length-1;boolean ranged=false;
            for(int i=0;i<64&&(line=r.readLine())!=null&&!line.isEmpty();i++){
                String h=line.toLowerCase(Locale.ROOT);
                if(!h.startsWith("range: bytes="))continue;
                String[] p=h.substring(13).split("-",-1);
                if(p.length==2&&p[0].matches("[0-9]{1,12}")){
                    from=Long.parseLong(p[0]);ranged=true;
                    if(p[1].matches("[0-9]{1,12}"))to=Math.min(to,Long.parseLong(p[1]));
                }
            }
            OutputStream out=s.getOutputStream();
            boolean head=first.startsWith("HEAD ");
            if((!head&&!first.startsWith("GET "))||!first.contains(" "+path+" ")||from>to){
                out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));return;
            }
            String header=(ranged?"HTTP/1.1 206 Partial Content\r\nContent-Range: bytes "+from+"-"+to+"/"+length+"\r\n":"HTTP/1.1 200 OK\r\n")
                +"Content-Type: video/mp4\r\nAccept-Ranges: bytes\r\nContent-Length: "+(to-from+1)+"\r\nConnection: close\r\n\r\n";
            out.write(header.getBytes(StandardCharsets.US_ASCII));
            if(head)return;
            in.seek(from);
            byte[] b=new byte[32768];long left=to-from+1;int n;
            while(left>0&&(n=in.read(b,0,(int)Math.min(b.length,left)))>0){out.write(b,0,n);left-=n;}
        }catch(IOException ignored){/* The player closes connections when it seeks. */}
    }
    @Override public void close(){try{server.close();}catch(IOException ignored){}}
}
