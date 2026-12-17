package jp.gacha.stock;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class ProvisionActivity extends Activity {
    private static final int PICK_QR=531;
    private static final int MAX_SIDE=4096;
    private static final int MAX_IMAGE_BYTES=8*1024*1024;
    private static final long MAX_PIXELS=2_000_000L;
    private final Handler main=new Handler(Looper.getMainLooper());
    private EditText cabinet, code, host;
    private TextView status;
    private Button importQr;
    private String trustedHost=FleetEnrollment.DEFAULT_HOST;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll=new ScrollView(this);
        LinearLayout list=new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        int inset=(int)(16*getResources().getDisplayMetrics().density);
        list.setPadding(inset,inset,inset,inset);
        scroll.addView(list);
        setContentView(scroll);
        addText(list,"機体登録");
        addText(list,"管理画面で発行したQRの画像を選びます。カメラは不要です。下の欄から手入力もできます。");
        host=field(list,"許可するWorkerのホスト名",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
        host.setText(trustedHost);
        button(list,"接続先を確認・固定",v->approveHost());
        importQr=button(list,"QR画像を選ぶ",v->pick());
        addText(list,"手入力");
        cabinet=field(list,"機体ID（例：M-02）",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        code=field(list,"登録コード",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        button(list,"手入力で確認",v->{
            try {confirm(FleetEnrollment.fromManual(trustedHost,cabinet.getText().toString().trim(),code.getText().toString().trim(),System.currentTimeMillis()));}
            catch (IllegalArgumentException ex) {status.setText("機体IDまたは登録コードが正しくありません。");}
        });
        status=addText(list,"まだ保存していません。");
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
    private void approveHost() {
        final String wanted;
        try {wanted=FleetEnrollment.requireHost(host.getText().toString().trim());}
        catch(IllegalArgumentException ex) {status.setText("許可対象は正確な workers.dev ホスト名だけです。");return;}
        new AlertDialog.Builder(this).setTitle("接続先を確認").setMessage("管理者から確認したホストですか？\n"+wanted)
            .setNegativeButton("戻る",null).setPositiveButton("このホストを許可",(a,b)->{
                trustedHost=wanted;status.setText("許可済み: "+wanted);
            }).show();
    }
    private void pick() {
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("image/*");
        try {startActivityForResult(i,PICK_QR);}
        catch(android.content.ActivityNotFoundException ex) {status.setText("画像選択が使えません。手入力してください。");}
    }
    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        if(req!=PICK_QR||result!=RESULT_OK||data==null||data.getData()==null)return;
        Uri uri=data.getData();
        if(!"content".equals(uri.getScheme())) {status.setText("端末の画像選択から開いてください。");return;}
        final String pin=trustedHost;
        importQr.setEnabled(false);
        status.setText("QRを確認中…");
        new Thread(()->{
            FleetEnrollment enrollment=null;
            try {enrollment=FleetEnrollment.parseQr(readQr(uri),pin,System.currentTimeMillis());}
            catch(Exception ignored) { /* do not log the QR or its URL */ }
            final FleetEnrollment parsed=enrollment;
            main.post(()->{
                if(isFinishing()||isDestroyed())return;
                importQr.setEnabled(true);
                if(parsed==null||!pin.equals(trustedHost)) status.setText("読めない、期限切れ、または許可した接続先と異なるQRです。");
                else confirm(parsed);
            });
        },"fleet-qr").start();
    }
    private String readQr(Uri uri) throws Exception {
        byte[] image;
        try(InputStream in=getContentResolver().openInputStream(uri);
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream()) {
            if(in==null)throw new java.io.IOException();
            byte[] block=new byte[8192];
            int read;
            while((read=in.read(block))!=-1) {
                if(read<=0 || bytes.size()+read>MAX_IMAGE_BYTES)throw new java.io.IOException();
                bytes.write(block,0,read);
            }
            image=bytes.toByteArray();
        }
        BitmapFactory.Options bounds=new BitmapFactory.Options();
        bounds.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(image,0,image.length,bounds);
        if(bounds.outWidth<=0||bounds.outHeight<=0||bounds.outWidth>MAX_SIDE*4||bounds.outHeight>MAX_SIDE*4)
            throw new java.io.IOException();
        BitmapFactory.Options limits=new BitmapFactory.Options();
        limits.inPreferredConfig=Bitmap.Config.ARGB_8888;
        limits.inSampleSize=1;
        while((long)(bounds.outWidth/limits.inSampleSize)*(bounds.outHeight/limits.inSampleSize)>MAX_PIXELS)
            limits.inSampleSize*=2;
        Bitmap bitmap=BitmapFactory.decodeByteArray(image,0,image.length,limits);
        if(bitmap==null)throw new java.io.IOException();
        try {
            int w=bitmap.getWidth(),h=bitmap.getHeight();
            if(w<8||h<8||(long)w*h>MAX_PIXELS)throw new java.io.IOException();
            int[] pixels=new int[w*h];
            bitmap.getPixels(pixels,0,w,0,0,w,h);
            RGBLuminanceSource source=new RGBLuminanceSource(w,h,pixels);
            return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
        } finally {bitmap.recycle();}
    }
    private void confirm(FleetEnrollment chosen) {
        File current=new File(getFilesDir(),"fleet-pilot.json");
        // Keep the already deployed, single-unit legacy configuration read-only from this screen.
        if(current.exists() && !isExistingMulti(current)) {
            status.setText("既存の1号機または不明な構成は、この画面から変更できません。");return;
        }
        boolean replaces=current.exists();
        new AlertDialog.Builder(this).setTitle(replaces?"既存の登録を置き換えますか？":"この機体を登録しますか？")
            .setMessage(chosen.cabinet+"\n"+chosen.url+"\n保存後、販売していないときに期限内にアプリを再起動してください。")
            .setNegativeButton("キャンセル",null).setPositiveButton(replaces?"上書き保存":"保存",(a,b)->{
                if(chosen.expires<=System.currentTimeMillis()||!chosen.url.equals("https://"+trustedHost)) {
                    status.setText("期限切れ、または接続先が変わりました。");return;
                }
                if(current.exists()!=replaces || (replaces&&!isExistingMulti(current))) {
                    status.setText("構成が変わりました。確認をやり直してください。");return;
                }
                try {
                    save(current,chosen);code.setText("");
                    status.setText("保存しました。接続は未確認です。安全なタイミングでアプリを再起動してください。");
                } catch(Exception ex) {status.setText("保存できませんでした。");}
            }).show();
    }
    private static boolean isExistingMulti(File f) {
        if(f.length()<=0||f.length()>1024)return false;
        try(InputStream in=new java.io.FileInputStream(f)) {
            byte[] bytes=new byte[(int)f.length()];
            new java.io.DataInputStream(in).readFully(bytes);
            JSONObject j=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
            return j.optString("cabinet").matches("M-(?:0[2-9]|[1-9]\\d{1,3})");
        } catch(Exception e) {return false;}
    }
    private static void save(File out,FleetEnrollment chosen) throws Exception {
        File staging=File.createTempFile("fleet-enroll-",".tmp",out.getParentFile());
        try {
            JSONObject config=new JSONObject().put("url",chosen.url).put("code",chosen.code).put("cabinet",chosen.cabinet);
            try(FileOutputStream f=new FileOutputStream(staging)) {
                f.write(config.toString().getBytes(StandardCharsets.UTF_8));f.getFD().sync();
            }
            if(!staging.renameTo(out))throw new java.io.IOException();
        } finally {staging.delete();}
    }
}
