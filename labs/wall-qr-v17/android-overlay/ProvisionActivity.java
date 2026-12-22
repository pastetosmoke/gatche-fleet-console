package jp.gacha.stock;

import android.app.Activity;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.InputType;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

public final class ProvisionActivity extends Activity {
    // This candidate is restricted to the signage staging service, never the sales service.
    private static final String HOST="gacha-wall-qr-staging.pastetosmoke.workers.dev";
    private static final long TTL=180_000L;
    private final Handler main=new Handler(Looper.getMainLooper());
    private EditText cabinet;
    private TextView status,manual;
    private ImageView qr;
    private Button verify;
    private Pending pending;
    private static final class Pending {
        final String cabinet,secret,code;
        final long deadline;
        Pending(String id,String secret,String code){
            this.cabinet=id;this.secret=secret;this.code=code;deadline=SystemClock.elapsedRealtime()+TTL;
        }
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll=new ScrollView(this);LinearLayout list=new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        int inset=(int)(16*getResources().getDisplayMetrics().density);
        list.setPadding(inset,inset,inset,inset);scroll.addView(list);setContentView(scroll);
        addText(list,"連屏の機体登録（検証）");
        addText(list,"ここに出すQRをFleetConsoleで読み取ります。カメラが使えない場合は機体IDと登録コードをFleetConsoleに手入力してください。");
        cabinet=field(list,"機体ID（検証機は M-22）",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        cabinet.setText("M-22");
        button(list,"登録用QRを表示",v->showQr());
        qr=new ImageView(this);qr.setContentDescription("この筐体の登録用QR");
        list.addView(qr,new LinearLayout.LayoutParams(-1,Math.min(inset*18,getResources().getDisplayMetrics().widthPixels-inset*2)));
        qr.setVisibility(View.GONE);
        manual=addText(list,"");manual.setTextIsSelectable(true);
        verify=button(list,"FleetConsoleでの承認を確認",v->check());
        verify.setEnabled(false);
        status=addText(list,"販売受付・在庫は変更しません。");
        if(new File(getFilesDir(),FleetPilot.SIGNAGE_CONFIG).exists())
            status.setText("既存の連屏設定があります。登録確認が成功するまで置き換えません。");
    }
    private TextView addText(LinearLayout list,String value) { TextView t=new TextView(this);t.setText(value);list.addView(t);return t; }
    private EditText field(LinearLayout list,String hint,int type) {
        EditText f=new EditText(this);f.setSingleLine();f.setHint(hint);f.setInputType(type);f.setSaveEnabled(false);
        if(android.os.Build.VERSION.SDK_INT>=26) f.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        list.addView(f);return f;
    }
    private Button button(LinearLayout list,String title,View.OnClickListener listener) {
        Button b=new Button(this); b.setText(title);b.setOnClickListener(listener);list.addView(b);return b;
    }
    private static String hex(byte[] bytes) {
        final char[] digits="0123456789abcdef".toCharArray();
        char[] out=new char[bytes.length*2];int i=0;
        for(byte b:bytes){out[i++]=digits[(b>>4)&15];out[i++]=digits[b&15];}
        return new String(out);
    }
    private void clear(){
        pending=null;qr.setImageDrawable(null);qr.setVisibility(View.GONE);manual.setText("");verify.setEnabled(false);
    }
    private void showQr(){
        clear();
        String id=cabinet.getText().toString().trim();
        if(!"M-22".equals(id)){status.setText("この検証版では M-22 のみ登録できます。");return;}
        try{
            byte[] raw=new byte[32];new SecureRandom().nextBytes(raw);
            String secret=hex(raw);
            String code=hex(MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.US_ASCII))).substring(0,32);
            Pending choice=new Pending(id,secret,code);
            String data="gachafleet://pair?host="+HOST+"&cabinet="+id+"&code="+code;
            com.google.zxing.common.BitMatrix matrix=new QRCodeWriter().encode(data,BarcodeFormat.QR_CODE,512,512);
            int[] pixels=new int[512*512];java.util.Arrays.fill(pixels,0xffffffff);
            for(int y=0;y<512;y++)for(int x=0;x<512;x++)if(matrix.get(x,y))pixels[y*512+x]=0xff000000;
            Bitmap bitmap=Bitmap.createBitmap(pixels,512,512,Bitmap.Config.ARGB_8888);
            qr.setImageBitmap(bitmap);qr.setVisibility(View.VISIBLE);manual.setText(code);
            pending=choice;verify.setEnabled(true);status.setText("3分間有効。FleetConsoleで承認してから確認してください。");
            main.postDelayed(()->{if(pending==choice){clear();status.setText("期限切れです。QRを作り直してください。");}},TTL);
        }catch(Exception ex){status.setText("QRを作成できませんでした。");}
    }
    private void check(){
        Pending choice=pending;
        if(choice==null||SystemClock.elapsedRealtime()>=choice.deadline)return;
        verify.setEnabled(false);status.setText("承認を確認中…");
        new Thread(()->{
            int response=0;HttpsURLConnection c=null;
            try{
                c=(HttpsURLConnection)new URL("https://"+HOST+"/api/v2/signage/pair-check").openConnection();
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(4000);c.setReadTimeout(4000);
                c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                byte[] data=new JSONObject().put("cabinet",choice.cabinet).put("secret",choice.secret).toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(data.length);
                try(java.io.OutputStream out=c.getOutputStream()){out.write(data);}
                response=c.getResponseCode();
                if(response==200){
                    byte[] buf=new byte[512];java.io.ByteArrayOutputStream reply=new java.io.ByteArrayOutputStream();
                    try(java.io.InputStream in=c.getInputStream()){
                        int n;while((n=in.read(buf))!=-1){if(reply.size()+n>1024)throw new java.io.IOException();reply.write(buf,0,n);}
                    }
                    JSONObject received=new JSONObject(new String(reply.toByteArray(),StandardCharsets.UTF_8));
                    if(!received.optBoolean("ok")||!choice.cabinet.equals(received.optString("cabinet")))response=0;
                }
            }catch(Exception ignored){response=0;}
            finally{if(c!=null)c.disconnect();}
            final int result=response;
            main.post(()->{
                if(isFinishing()||isDestroyed()||pending!=choice||SystemClock.elapsedRealtime()>=choice.deadline)return;
                verify.setEnabled(true);
                if(result!=200){status.setText(result==404?"承認待ちです。FleetConsole側を確認してください。":"検証サーバーに接続できません。現在の設定は変更していません。");return;}
                try{
                    save(new File(getFilesDir(),FleetPilot.SIGNAGE_CONFIG),HOST,choice.cabinet,choice.secret);
                    GachaService live=GachaService.instance;
                    if(live!=null)live.reloadSignage();else GachaService.start(this);
                    clear();status.setText("承認済みの連屏設定を保存しました。接続の成立はFleetConsoleの機体状態で確認してください。");
                }catch(Exception ex){status.setText("保存できませんでした。");}
            });
        },"fleet-pair-check").start();
    }
    @Override protected void onDestroy(){pending=null;main.removeCallbacksAndMessages(null);super.onDestroy();}
    private static void save(File out,String host,String cabinet,String secret) throws Exception {
        File staging=File.createTempFile("fleet-enroll-",".tmp",out.getParentFile());
        try {
            JSONObject config=new JSONObject().put("url","https://"+host).put("code",secret).put("cabinet",cabinet);
            try(FileOutputStream f=new FileOutputStream(staging)) {
                f.write(config.toString().getBytes(StandardCharsets.UTF_8));f.getFD().sync();
            }
            if(!staging.renameTo(out))throw new java.io.IOException();
        } finally {staging.delete();}
    }
}
