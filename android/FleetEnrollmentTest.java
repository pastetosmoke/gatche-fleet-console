package jp.gacha.stock;
import java.net.URLEncoder;
import java.util.HashMap;
import java.util.Map;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.google.zxing.qrcode.QRCodeWriter;

public final class FleetEnrollmentTest {
    static final long NOW=1_900_000_000_000L;
    static final String HOST=FleetEnrollment.DEFAULT_HOST;
    static final String TOKEN="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    static String uri(String host,String cabinet,long expires){
        return "gachafleet://enroll?url="+URLEncoder.encode("https://"+host,java.nio.charset.StandardCharsets.UTF_8)
            +"&cabinet="+cabinet+"&code="+TOKEN+"&expires="+expires;
    }
    static void deny(String qr) {
        try { FleetEnrollment.parseQr(qr,HOST,NOW);throw new AssertionError("invalid enrollment accepted"); }
        catch(IllegalArgumentException expected) {}
    }
    static void check(boolean v){if(!v)throw new AssertionError();}
    public static void main(String[] argv) throws Exception {
        String valid=uri(HOST,"M-100",NOW+270000);
        BitMatrix qr=new QRCodeWriter().encode(valid,BarcodeFormat.QR_CODE,640,640);
        int[] pix=new int[640*640];
        for(int y=0;y<640;y++)for(int x=0;x<640;x++)pix[y*640+x]=qr.get(x,y)?0xff000000:0xffffffff;
        String decoded=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(640,640,pix)))).getText();
        FleetEnrollment found=FleetEnrollment.parseQr(decoded,HOST,NOW);
        check(found.cabinet.equals("M-100") && found.url.equals("https://"+HOST) && found.code.equals(TOKEN));
        check(FleetEnrollment.fromManual(HOST,"M-02",TOKEN,NOW).expires==NOW+300000);
        deny(uri("other-worker.pastetosmoke.workers.dev","M-02",NOW+300000));
        deny(uri(HOST.concat(".invalid.test"),"M-02",NOW+300000));
        deny(uri(HOST,"M-01",NOW+299999));
        deny(uri(HOST,"M-02",NOW)); deny(uri(HOST,"M-02",NOW+300001));
        deny(valid+"&code="+TOKEN); deny(valid+"&unknown=x"); deny(valid+"#test");
        deny(valid.replace("https%3A", "http%3A"));
        deny(valid.replace(HOST,HOST+"%2Fregister"));
        deny(valid.replace(HOST,"attacker%40"+HOST));
        deny(valid.replace(HOST,HOST+"%3A444"));
        deny(valid.replace(TOKEN,"wrong"));
        System.out.println("PASS QR image round-trip, manual code, exact Worker pin, reserved ID, TTL, duplicates, host confusion, inactive paths");
    }
}
