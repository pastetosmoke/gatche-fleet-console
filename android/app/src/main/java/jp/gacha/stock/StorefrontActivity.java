package jp.gacha.stock;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.TextView;

/** Local candidate opened from the stock app. No network or payment controls on this screen. */
public final class StorefrontActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView message;
    private final Runnable refresh = new Runnable() {
        @Override public void run() {
            GachaService service=GachaService.instance;
            StorefrontState.View screen=service==null?StorefrontState.View.UNKNOWN:service.storefrontView();
            String text;
            switch(screen){
                case IDLE: text="ガチャ受付中"; break;
                case BUSY: text="取引中"; break;
                case VERIFYING: text="排出を確認中"; break;
                case REPORTED: text="筐体から排出判定を受信"; break;
                case FAILED: text="排出エラー"; break;
                default: text="筐体の状態を確認中"; break;
            }
            if(!text.contentEquals(message.getText())) message.setText(text);
            handler.postDelayed(this,250);
        }
    };
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        message=new TextView(this);
        message.setGravity(Gravity.CENTER);
        message.setTextColor(Color.WHITE);
        message.setBackgroundColor(0xff161c34);
        message.setTextSize(34);
        message.setLayoutParams(new ViewGroup.LayoutParams(-1,-1));
        setContentView(message);
    }
    @Override protected void onResume() { super.onResume(); handler.post(refresh); }
    @Override protected void onPause() { handler.removeCallbacks(refresh); super.onPause(); }
}
