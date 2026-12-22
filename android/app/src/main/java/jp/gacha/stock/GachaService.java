package jp.gacha.stock;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** Keeps the USB link to the ESP, mirrors its status, logs events and serves the LAN admin page. */
public class GachaService extends Service implements EspLink.Listener {
    public static final int HTTP_PORT = 8080;
    private static final String CHANNEL = "gacha";
    private static final String ACTION_USB_PERMISSION = "jp.gacha.stock.USB_PERMISSION";
    private static final int MAX_EVENTS = 300;
    private static final String ACTION_TEST_SCREEN = "jp.gacha.stock.TEST_SCREEN";
    private StorefrontState.View testView;
    private long testUntil;
    /** Commands the app and the admin page may send. Everything else is refused. */
    static final Pattern ALLOWED = Pattern.compile(
            "^(STATUS|HELLO|MREAD (A00[1-9A-E]|[1-9]|1[0-4])|MWRITE (A00[47]|[47]) \\d{1,4}|DROP|COUNT \\d{1,4}|ADD \\d{1,4}|RECONCILE \\d{1,4}|PAUSE [01]|DONE \\d{1,3}|PRESS [1-4]( \\d{2,4})?|KEY [0-9A-Z]|HIDAUTO [01])$");

    static volatile GachaService instance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private UsbManager usb;
    private EspLink link;
    private WebServer web;
    private volatile FleetPilot fleetPilot;
    private PowerManager.WakeLock wake;
    private long lastPermissionAsk;

    private final Object lock = new Object();
    private final StorefrontState storefront=new StorefrontState();
    private JSONObject lastStatus;
    private JSONObject lastHello;
    private long lastStatusAt;
    private long fleetStatusElapsed = -1;
    private String linkState = "未接続";
    private final ArrayDeque<JSONObject> events = new ArrayDeque<>();

    public static void start(Context ctx) {
        Intent i = new Intent(ctx, GachaService.class);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        usb = (UsbManager) getSystemService(USB_SERVICE);
        link = new EspLink(usb, this);
        startAsForeground();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gacha:link");
        wake.acquire();
        IntentFilter f = new IntentFilter();
        f.addAction(ACTION_USB_PERMISSION);
        f.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        f.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(usbReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(usbReceiver, f);
        web = new WebServer(this, HTTP_PORT);
        web.start();
        loadEventsFromDisk();
        main.post(tick);
        fleetPilot = FleetPilot.start(this);
        // A wall cabinet shows the screen itself, including after boot.
        if (fleetPilot != null && fleetPilot.wall() != null)
            startActivity(new Intent(this, StorefrontActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        main.post(this::ensureConnected);
        // Screen rehearsal from adb (this service is not exported). Display only: no USB, stock or sales.
        if(intent!=null&&ACTION_TEST_SCREEN.equals(intent.getAction())){
            String view=intent.getStringExtra("view");
            synchronized(lock){
                testView=null;
                for(StorefrontState.View v:StorefrontState.View.values())if(v.name().equals(view))testView=v;
                testUntil=android.os.SystemClock.elapsedRealtime()+Math.max(0,Math.min(intent.getIntExtra("ms",0),60000));
            }
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if(fleetPilot != null) fleetPilot.stop();
        main.removeCallbacksAndMessages(null);
        try { unregisterReceiver(usbReceiver); } catch (Exception ignored) { }
        link.close();
        web.stop();
        hookPool.shutdownNow();
        if (wake.isHeld()) wake.release();
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    // ---------------------------------------------------------------- foreground + notification
    private void startAsForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "ガチャ在庫", NotificationManager.IMPORTANCE_LOW));
        }
        Notification n = buildNotification("起動中");
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(1, n);
    }

    private Notification buildNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        return b.setSmallIcon(android.R.drawable.ic_menu_agenda)
                .setContentTitle("ガチャ在庫")
                .setContentText(text)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private String lastNotice = "";
    private void updateNotification() {
        String text = summaryLine();
        if (text.equals(lastNotice)) return;
        lastNotice = text;
        getSystemService(NotificationManager.class).notify(1, buildNotification(text));
    }

    // ---------------------------------------------------------------- USB
    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            main.post(GachaService.this::ensureConnected);
        }
    };

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            ensureConnected();
            updateNotification();
            main.postDelayed(this, 2000);
        }
    };

    private void ensureConnected() {
        UsbDevice d = EspLink.find(usb);
        if (d == null) {
            synchronized (lock) {
                fleetStatusElapsed = -1;
                storefront.reset();
                if (link.isOpen()) link.close();
            }
            setLinkState("ESPが見つかりません（USBを確認）");
            return;
        }
        if (link.isOpen() && d.equals(link.device())) {
            setLinkState(System.currentTimeMillis() - lastStatusAt < 5000 ? "接続中" : "接続中（応答待ち）");
            return;
        }
        if (!usb.hasPermission(d) && selfGrant(d)) setLinkState("USBの使用許可を自動で付けました");
        if (!usb.hasPermission(d)) {
            setLinkState("USBの使用許可を待っています");
            long now = System.currentTimeMillis();
            if (now - lastPermissionAsk > 10000) {
                lastPermissionAsk = now;
                Intent i = new Intent(ACTION_USB_PERMISSION).setPackage(getPackageName());
                int fl = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
                usb.requestPermission(d, PendingIntent.getBroadcast(this, 0, i, fl));
            }
            return;
        }
        String err;
        synchronized (lock) {
            fleetStatusElapsed = -1;
            storefront.reset();
            err = link.open(d);
        }
        if (err != null) setLinkState(err);
        else { setLinkState("接続中（応答待ち）"); link.send("STATUS"); link.send("HELLO"); }
    }

    private void setLinkState(String s) {
        synchronized (lock) { linkState = s; }
    }

    @Override
    public void onLine(String line) {
        if (!line.startsWith("J ")) return;  // human-readable lines are ignored
        JSONObject j;
        try { j = new JSONObject(line.substring(2)); } catch (Exception e) { return; }
        String t = j.optString("t");
        long now = System.currentTimeMillis();
        if ("st".equals(t)) {
            synchronized (lock) {
                lastStatus = j; lastStatusAt = now; fleetStatusElapsed = android.os.SystemClock.elapsedRealtime();
                boolean blocked=!j.optBoolean("storage") || j.optBoolean("paused",true) || j.optBoolean("menu",true)
                        || j.optBoolean("audit",true) || j.optBoolean("reconcile",true) || !j.optBoolean("gate");
                storefront.status(fleetStatusElapsed,j.optLong("boot",-1),j.optString("sale"),
                        j.optBoolean("ready") && j.optBoolean("counted"),j.optBoolean("pending",true),blocked);
            }
            return;
        }
        if ("hello".equals(t)) { onHello(j, now); return; }
        if ("menu".equals(t)) {
            try { j.put("phone", now); } catch (Exception ignored) { }
            addEvent(j);
            postWebhook(j);
            return;
        }
        if ("ev".equals(t) || "res".equals(t)) {
            try { j.put("phone", now); } catch (Exception ignored) { }
            addEvent(j);
            if ("ev".equals(t)) {
                synchronized(lock) {
                    storefront.event(android.os.SystemClock.elapsedRealtime(),j.optLong("boot",-1),j.optLong("seq",-1),
                            j.optString("ev"),j.optString("detail"));
                }
                final JSONObject ev = j;
                main.post(() -> EtvBridge.onEvent(this, ev));
                postWebhook(ev);
            }
        }
    }

    /**
     * The ESP sends hello when the app opens the port and on HELLO. Its boot counter (kept in the ESP's
     * flash) tells whether the ESP kept running while Android was down: same boot = it kept running,
     * a new boot with reset POWERON = its power (USB VBUS) was cut.
     */
    private void onHello(JSONObject j, long now) {
        String id = j.optString("esp_id", "?");
        long boot = j.optLong("boot", -1);
        String reset = j.optString("reset", "?");
        SharedPreferences p = getSharedPreferences("gacha", MODE_PRIVATE);
        long prev = p.getLong("espBoot_" + id, -1);
        synchronized (lock) { lastHello = j; }
        if (boot >= 0) p.edit().putLong("espBoot_" + id, boot).apply();
        String verdict;
        if (prev < 0) verdict = "first";
        else if (boot == prev) verdict = "same_boot";
        else if (boot > prev) verdict = "POWERON".equals(reset) ? "power_lost" : "esp_reset";
        else verdict = "counter_back";
        try {
            JSONObject ev = new JSONObject();
            ev.put("t", "ev");
            ev.put("ev", "esp_hello");
            ev.put("detail", verdict + " boot " + prev + "->" + boot + " reset=" + reset);
            ev.put("verdict", verdict);
            ev.put("esp_id", id);
            ev.put("boot", boot);
            ev.put("prevBoot", prev);
            ev.put("reset", reset);
            ev.put("rst_raw", j.optInt("rst_raw", -1));
            ev.put("fw", j.optString("fw"));
            ev.put("mono", j.optLong("mono", -1));
            ev.put("why", j.optString("why"));
            ev.put("androidUptimeMs", android.os.SystemClock.elapsedRealtime());
            ev.put("phone", now);
            addEvent(ev);
            postWebhook(ev);
        } catch (Exception ignored) { }
    }

    /** Grants this app the USB permission itself (needs MANAGE_USB). Avoids the dialog after every reboot. */
    private boolean selfGrant(UsbDevice d) {
        try {
            java.lang.reflect.Method m = UsbManager.class.getDeclaredMethod("grantPermission", UsbDevice.class, String.class);
            m.setAccessible(true);
            m.invoke(usb, d, getPackageName());
            return usb.hasPermission(d);
        } catch (Throwable t) {
            return false;
        }
    }

    // ---------------------------------------------------------------- commands
    /** Returns null on success, or a reason. */
    public String sendCommand(String cmd, String source) {
        cmd = cmd == null ? "" : cmd.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED.matcher(cmd).matches()) return "使えないコマンドです";
        if (!link.isOpen()) return "ESPに接続していません";
        if (!link.send(cmd)) return "送信に失敗しました";
        try {
            JSONObject j = new JSONObject();
            j.put("t", "cmd"); j.put("cmd", cmd); j.put("from", source); j.put("phone", System.currentTimeMillis());
            addEvent(j);
        } catch (Exception ignored) { }
        return null;
    }

    boolean fleetHidAutoCapable() {
        synchronized (lock) {
            JSONObject st = lastStatus;
            return st != null && HidAutoPolicy.capable(link.isOpen(), fleetStatusAge(),
                st.opt("fw"), st.opt("hidAuto"), st.opt("sale"), st.opt("pending"),
                st.opt("credit"), st.opt("menu"));
        }
    }

    /** Only the explicit signed Cloudflare action can enter this path. */
    boolean sendFleetHidAuto(Object enabled) {
        synchronized (lock) {
            JSONObject st = lastStatus;
            if (st == null) return false;
            String cmd = HidAutoPolicy.command(enabled, link.isOpen(), fleetStatusAge(),
                st.opt("fw"), st.opt("hidAuto"), st.opt("sale"), st.opt("pending"),
                st.opt("credit"), st.opt("menu"));
            return cmd != null && sendCommand(cmd, "Cloudflare") == null;
        }
    }

    boolean fleetCommandCapable(String kind) {
        synchronized (lock) {
            JSONObject st=lastStatus;
            return FleetCommandPolicy.capable(kind,link.isOpen(),fleetStatusAge(),st==null?null:st::opt);
        }
    }

    /** Policy and queue replay checks do not constitute an ESP acknowledgement. */
    String sendFleetCommand(String kind, JSONObject params) {
        synchronized (lock) {
            JSONObject st=lastStatus;
            FleetCommandPolicy.Decision d=FleetCommandPolicy.command(kind,params::opt,link.isOpen(),fleetStatusAge(),
                st==null?null:st::opt);
            if(d.result!=null)return d.result;
            return sendCommand(d.command,"Cloudflare")==null?"usb_sent":"usb_failed";
        }
    }

    private long fleetStatusAge() {
        return fleetStatusElapsed < 0 ? -1 : android.os.SystemClock.elapsedRealtime() - fleetStatusElapsed;
    }

    // ---------------------------------------------------------------- state for UI / web
    WallPlaylist wallPlaylist(){return fleetPilot==null?null:fleetPilot.wall();}

    StorefrontState.View storefrontView() {
        synchronized(lock) {
            if(testView!=null&&android.os.SystemClock.elapsedRealtime()<testUntil)return testView;
            StorefrontState.View view=link.isOpen()?storefront.view(android.os.SystemClock.elapsedRealtime()):StorefrontState.View.UNKNOWN;
            // A signage screen keeps playing without a usable ESP; known transaction states still win.
            return view==StorefrontState.View.UNKNOWN&&fleetPilot!=null&&fleetPilot.signageOnly()?StorefrontState.View.IDLE:view;
        }
    }

    public JSONObject snapshot() {
        JSONObject o = new JSONObject();
        try {
            synchronized (lock) {
                o.put("link", linkState);
                o.put("status", lastStatus == null ? JSONObject.NULL : lastStatus);
                o.put("statusAgeMs", lastStatus == null ? -1 : System.currentTimeMillis() - lastStatusAt);
                o.put("hello", lastHello == null ? JSONObject.NULL : lastHello);
            }
            o.put("ip", wifiIp());
            o.put("usb", link.diag());
            o.put("port", HTTP_PORT);
        } catch (Exception ignored) { }
        return o;
    }

    public JSONArray eventsJson(int max) {
        JSONArray a = new JSONArray();
        synchronized (lock) {
            List<JSONObject> list = new ArrayList<>(events);
            Collections.reverse(list);  // newest first
            for (int i = 0; i < list.size() && i < max; i++) a.put(list.get(i));
        }
        return a;
    }

    public String summaryLine() {
        synchronized (lock) {
            if (lastStatus == null || System.currentTimeMillis() - lastStatusAt > 5000) return linkState;
            return "在庫 " + lastStatus.optInt("stock") + " ・ " + stateText(lastStatus);
        }
    }

    static String stateText(JSONObject s) {
        if (s == null) return "-";
        if (!s.optBoolean("counted")) return "在庫が未設定";
        if (s.optBoolean("reconcile") || s.optBoolean("audit")) return "要確認（在庫を設定し直してください）";
        if (s.optBoolean("paused")) return "一時停止中";
        switch (s.optString("sale")) {
            case "countdown": return "販売中（カウントダウン）";
            case "waiting": return "排出確認中";
            case "failed": return "排出失敗（FFFE）";
        }
        if (s.optInt("stock") == 0) return "売り切れ（受付停止）";
        return s.optBoolean("gate") ? "受付中" : "受付停止";
    }

    public String pin() {
        SharedPreferences p = getSharedPreferences("gacha", MODE_PRIVATE);
        String pin = p.getString("pin", null);
        if (pin == null) {
            pin = String.format(Locale.ROOT, "%04d", new SecureRandom().nextInt(10000));
            p.edit().putString("pin", pin).apply();
        }
        return pin;
    }

    public String apiKey() {
        SharedPreferences p = getSharedPreferences("gacha", MODE_PRIVATE);
        String key = p.getString("apiKey", null);
        if (key == null) {
            byte[] b = new byte[12];
            new SecureRandom().nextBytes(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x));
            key = sb.toString();
            p.edit().putString("apiKey", key).apply();
        }
        return key;
    }

    public String webhookUrl() {
        return getSharedPreferences("gacha", MODE_PRIVATE).getString("webhook", "");
    }

    public void setWebhookUrl(String url) {
        getSharedPreferences("gacha", MODE_PRIVATE).edit().putString("webhook", url == null ? "" : url.trim()).apply();
    }

    public JSONObject configJson() {
        JSONObject o = new JSONObject();
        try { o.put("webhookUrl", webhookUrl()); o.put("port", HTTP_PORT); o.put("apiVersion", 1); } catch (Exception ignored) { }
        return o;
    }

    /** Sends each ESP event to the configured URL as JSON (fire and forget, 3 s timeout). */
    private final java.util.concurrent.ExecutorService hookPool = java.util.concurrent.Executors.newSingleThreadExecutor();
    private void postWebhook(JSONObject ev) {
        final String url = webhookUrl();
        if (url.isEmpty()) return;
        final String body = ev.toString();
        hookPool.execute(() -> {
            java.net.HttpURLConnection c = null;
            try {
                c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setConnectTimeout(3000);
                c.setReadTimeout(3000);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                c.setRequestProperty("X-Gacha-Event", ev.optString("ev"));
                try (java.io.OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
                c.getResponseCode();
            } catch (Exception ignored) {
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    static String wifiIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return "?";
    }

    // ---------------------------------------------------------------- event log (memory + CSV file)
    private void addEvent(JSONObject j) {
        synchronized (lock) {
            events.addLast(j);
            while (events.size() > MAX_EVENTS) events.removeFirst();
        }
        appendLog(j);
    }

    private File logFile() { return new File(getFilesDir(), "events.jsonl"); }

    private void appendLog(JSONObject j) {
        try (FileOutputStream f = new FileOutputStream(logFile(), true)) {
            f.write((j.toString() + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }

    private void loadEventsFromDisk() {
        File f = logFile();
        if (!f.exists()) return;
        try {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                byte[] b = new byte[8192]; int n;
                while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            }
            String[] lines = new String(bo.toByteArray(), StandardCharsets.UTF_8).split("\n");
            synchronized (lock) {
                for (int i = Math.max(0, lines.length - MAX_EVENTS); i < lines.length; i++) {
                    if (lines[i].isEmpty()) continue;
                    try { events.addLast(new JSONObject(lines[i])); } catch (Exception ignored) { }
                }
            }
        } catch (Exception ignored) { }
    }

    static String clock(long ms) {
        return new SimpleDateFormat("MM/dd HH:mm:ss", Locale.JAPAN).format(new Date(ms));
    }
}
