package jp.gacha.stock;

import android.content.Intent;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

/** One screen: stock, the WEB100 LED, its four buttons, stock operations, LAN/API info and the event log. */
public class MainActivity extends Activity {
    private final Handler h = new Handler(Looper.getMainLooper());
    private TextView stockView, soldView, stateView, linkView, ledView, infoView, eventsView;
    private EditText numInput;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        GachaService.start(this);
        setContentView(buildUi());
    }

    @Override
    protected void onResume() {
        super.onResume();
        GachaService.start(this);
        h.post(refresh);
    }

    @Override
    protected void onPause() {
        super.onPause();
        h.removeCallbacks(refresh);
    }

    private final Runnable refresh = new Runnable() {
        @Override
        public void run() {
            update();
            h.postDelayed(this, 1000);
        }
    };

    // ------------------------------------------------------------------ UI
    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private LinearLayout card(LinearLayout root, String title) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(dp(16), dp(12), dp(16), dp(14));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(12));
        c.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(12);
        root.addView(c, lp);
        c.addView(label(title));
        return c;
    }

    private TextView label(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(12);
        t.setTextColor(0xff6b7280);
        t.setPadding(0, 0, 0, dp(6));
        return t;
    }

    private TextView text(float size) {
        TextView t = new TextView(this);
        t.setTextSize(size);
        t.setTextColor(0xff1d2330);
        return t;
    }

    private LinearLayout row(LinearLayout parent) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(6);
        parent.addView(r, lp);
        return r;
    }

    private Button button(LinearLayout parent, String s, View.OnClickListener l) {
        Button btn = new Button(this);
        btn.setText(s);
        btn.setAllCaps(false);
        btn.setOnClickListener(l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
        lp.rightMargin = dp(6);
        parent.addView(btn, lp);
        return btn;
    }

    private View buildUi() {
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0xfff4f5f7);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(16));
        sv.addView(root);
        // Newer Android draws behind the status/navigation bars: keep the content clear of them.
        sv.setOnApplyWindowInsetsListener((v, insets) -> {
            root.setPadding(dp(16), dp(16) + insets.getSystemWindowInsetTop(), dp(16), dp(16) + insets.getSystemWindowInsetBottom());
            return insets;
        });

        TextView title = text(20);
        title.setText("ガチャ在庫");
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPadding(0, 0, 0, dp(10));
        root.addView(title);
        button(row(root), "QRで機体を登録", v -> startActivity(new Intent(this, ProvisionActivity.class)));
        button(row(root), "店頭表示を開く（検証用）", v -> startActivity(new Intent(this, StorefrontActivity.class)));

        // stock
        LinearLayout c1 = card(root, "在庫");
        LinearLayout r1 = row(c1);
        stockView = text(44);
        stockView.setTypeface(Typeface.DEFAULT_BOLD);
        r1.addView(stockView);
        soldView = text(13);
        soldView.setTextColor(0xff6b7280);
        soldView.setPadding(dp(14), 0, 0, 0);
        r1.addView(soldView);
        stateView = text(16);
        c1.addView(stateView);
        linkView = text(12);
        linkView.setTextColor(0xff6b7280);
        c1.addView(linkView);

        // LED + buttons
        LinearLayout c2 = card(root, "WEB100 の表示");
        ledView = new TextView(this);
        ledView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        ledView.setTextSize(44);
        ledView.setLetterSpacing(0.25f);
        ledView.setTextColor(0xffff3b30);
        ledView.setGravity(Gravity.CENTER);
        ledView.setPadding(dp(12), dp(6), dp(12), dp(6));
        GradientDrawable led = new GradientDrawable();
        led.setColor(0xff111111);
        led.setCornerRadius(dp(8));
        ledView.setBackground(led);
        c2.addView(ledView, new LinearLayout.LayoutParams(-2, -2));
        c2.addView(label("ボタン（ESPが押します）"));
        LinearLayout keys = row(c2);
        button(keys, "OK", v -> send("PRESS 1 300"));
        button(keys, "－", v -> send("PRESS 2 300"));
        button(keys, "＋", v -> send("PRESS 3 300"));
        button(keys, "BACK", v -> send("PRESS 4 300"));
        c2.addView(label("ETVへのキー送信（ESPがキーボードとして打ちます）"));
        LinearLayout etv = row(c2);
        button(etv, "決済表示（1）", v -> send("KEY 1"));
        button(etv, "排出表示（2）", v -> send("KEY 2"));
        LinearLayout etv2 = row(c2);
        button(etv2, "自動送信オン", v -> send("HIDAUTO 1"));
        button(etv2, "自動送信オフ", v -> send("HIDAUTO 0"));

        // stock operations
        LinearLayout c3 = card(root, "在庫の操作");
        LinearLayout r3 = row(c3);
        numInput = new EditText(this);
        numInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        numInput.setText("10");
        numInput.setSelectAllOnFocus(true);
        r3.addView(numInput, new LinearLayout.LayoutParams(dp(90), -2));
        button(r3, "在庫数をこの値に", v -> withNumber("RECONCILE", true));
        button(r3, "補充（＋）", v -> withNumber("ADD", false));
        LinearLayout r4 = row(c3);
        button(r4, "受付を一時停止", v -> send("PAUSE 1"));
        button(r4, "受付を再開", v -> send("PAUSE 0"));

        // LAN / API
        LinearLayout c4 = card(root, "管理ページ・API（同じWi-Fiの中から）");
        infoView = text(13);
        infoView.setTextIsSelectable(true);
        c4.addView(infoView);

        // events
        LinearLayout c5 = card(root, "記録（新しい順）");
        eventsView = text(13);
        c5.addView(eventsView);
        return sv;
    }

    private void withNumber(String cmd, boolean confirm) {
        int n;
        try { n = Integer.parseInt(numInput.getText().toString().trim()); } catch (Exception e) { n = -1; }
        if (n < 0 || n > 9999) { toast("0〜9999で入力してください"); return; }
        final String c = cmd + " " + n;
        if (!confirm) { send(c); return; }
        new AlertDialog.Builder(this)
                .setMessage("在庫数を " + n + " にします。よろしいですか？")
                .setPositiveButton("はい", (d, w) -> send(c))
                .setNegativeButton("やめる", null)
                .show();
    }

    private void send(String cmd) {
        GachaService s = GachaService.instance;
        if (s == null) { toast("サービスが起動していません"); return; }
        String err = s.sendCommand(cmd, "app");
        toast(err == null ? "送信しました：" + cmd : "できませんでした：" + err);
        h.postDelayed(this::update, 500);
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
    }

    // ------------------------------------------------------------------ refresh
    private void update() {
        GachaService s = GachaService.instance;
        if (s == null) { stateView.setText("サービス起動中…"); return; }
        JSONObject snap = s.snapshot();
        JSONObject st = snap.optJSONObject("status");
        long age = snap.optLong("statusAgeMs", -1);
        boolean fresh = st != null && age >= 0 && age < 5000;

        stockView.setText(st != null && st.optBoolean("counted") ? String.valueOf(st.optInt("stock")) : "-");
        soldView.setText(st != null ? "販売 " + st.optInt("sold") + " 回" : "");
        String state = fresh ? GachaService.stateText(st) : "ESPの状態が届いていません";
        if (fresh && st.optBoolean("hidAuto")) state += "　［ETV自動送信オン］";
        stateView.setText(state);
        stateView.setTextColor(!fresh || state.startsWith("要確認") || state.startsWith("排出失敗") ? 0xffb91c1c
                : state.startsWith("受付中") || state.startsWith("販売中") || state.startsWith("排出確認") ? 0xff0a7a3e : 0xffb45309);
        linkView.setText("ESP: " + snap.optString("link"));
        ledView.setText(fresh && st.optInt("valid") == 15 ? st.optString("ram") : "----");

        String ip = snap.optString("ip");
        infoView.setText("ブラウザ： http://" + ip + ":" + GachaService.HTTP_PORT + "/\n"
                + "APIコンソール： http://" + ip + ":" + GachaService.HTTP_PORT + "/console\n"
                + "PIN： " + s.pin() + "\n"
                + "API： http://" + ip + ":" + GachaService.HTTP_PORT + "/api/v1/status\n"
                + "APIキー： " + s.apiKey() + "\n"
                + "Webhook： " + (s.webhookUrl().isEmpty() ? "未設定" : s.webhookUrl()));

        JSONArray ev = s.eventsJson(30);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < ev.length(); i++) {
            JSONObject e = ev.optJSONObject(i);
            if (e == null) continue;
            sb.append(GachaService.clock(e.optLong("phone"))).append("  ").append(describe(e)).append('\n');
        }
        eventsView.setText(sb.length() == 0 ? "まだありません" : sb.toString());
    }

    static String describe(JSONObject e) {
        String t = e.optString("t");
        if ("cmd".equals(t)) return "操作 " + e.optString("cmd") + "（" + e.optString("from") + "）";
        if ("res".equals(t)) return "結果 " + e.optString("cmd") + "：" + e.optString("r");
        String name;
        switch (e.optString("ev")) {
            case "sale_started": name = "販売開始（コイン投入）"; break;
            case "countdown_end": name = "ハンドル回転／カウント終了"; break;
            case "dispensed": name = "排出成功（在庫−1）"; break;
            case "dispense_failed": name = "排出失敗（FFFE）"; break;
            case "stock_set": name = "在庫を設定"; break;
            case "display_normal": name = "表示が正常に戻った"; break;
            case "key_sent": name = "ETVへキー送信"; break;
            default: name = e.optString("ev");
        }
        String d = e.optString("detail");
        switch (d) {
            case "turned": d = "途中で回した"; break;
            case "timeout": d = "最後まで数えた"; break;
            case "next_sale": d = "次の販売で確認"; break;
            case "display": d = "60秒FFFEなし"; break;
            case "RECONCILE": d = "設定"; break;
            case "ADD": d = "補充"; break;
        }
        return name + (d.isEmpty() ? "" : "（" + d + "）") + "　在庫 " + e.optInt("stock");
    }
}
