package jp.gacha.stock;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * HTTP server on the LAN: the admin page (/) and a JSON API (/api/v1/...).
 * Every /api/v1 call needs the API key (header "X-Api-Key" or "Authorization: Bearer ...").
 * The admin page authenticates with the 4-digit PIN (header "X-Pin").
 * See API.md in the project for the full list.
 */
public class WebServer {
    private final GachaService svc;
    private final int port;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private volatile ServerSocket server;
    private volatile boolean running;

    public WebServer(GachaService svc, int port) {
        this.svc = svc;
        this.port = port;
    }

    public void start() {
        running = true;
        Thread t = new Thread(() -> {
            while (running) {
                try (ServerSocket ss = new ServerSocket()) {
                    ss.setReuseAddress(true);
                    ss.bind(new InetSocketAddress(port));
                    server = ss;
                    while (running) {
                        Socket s = ss.accept();
                        pool.execute(() -> handle(s));
                    }
                } catch (Exception e) {
                    if (!running) return;
                    try { Thread.sleep(3000); } catch (InterruptedException ignored) { return; }
                }
            }
        }, "web");
        t.setDaemon(true);
        t.start();
    }

    public void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        pool.shutdownNow();
    }

    // ------------------------------------------------------------------ request handling
    private static final class Req {
        String method, path, query = "";
        final Map<String, String> headers = new HashMap<>();
        String body = "";
        String remote = "";
        String header(String k) { String v = headers.get(k.toLowerCase(Locale.ROOT)); return v == null ? "" : v; }
    }

    private void handle(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(5000);
            InputStream in = new BufferedInputStream(sock.getInputStream());
            String requestLine = readLine(in);
            if (requestLine == null) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            Req r = new Req();
            r.method = parts[0];
            String full = parts[1];
            int q = full.indexOf('?');
            r.path = q >= 0 ? full.substring(0, q) : full;
            if (q >= 0) r.query = full.substring(q + 1);
            r.remote = sock.getInetAddress().getHostAddress();
            String h;
            int len = 0;
            while ((h = readLine(in)) != null && !h.isEmpty()) {
                int c = h.indexOf(':');
                if (c <= 0) continue;
                String k = h.substring(0, c).trim().toLowerCase(Locale.ROOT);
                String v = h.substring(c + 1).trim();
                r.headers.put(k, v);
                if (k.equals("content-length")) { try { len = Integer.parseInt(v); } catch (Exception ignored) { } }
            }
            if (len > 8192) len = 8192;
            byte[] body = new byte[Math.max(len, 0)];
            int got = 0;
            while (got < len) { int n = in.read(body, got, len - got); if (n < 0) break; got += n; }
            r.body = new String(body, 0, got, StandardCharsets.UTF_8);
            route(r, sock.getOutputStream());
        } catch (Exception ignored) { }
    }

    private void route(Req r, OutputStream out) throws Exception {
        if ("OPTIONS".equals(r.method)) { send(out, 204, "text/plain", ""); return; }
        if ("GET".equals(r.method) && ("/".equals(r.path) || "/index.html".equals(r.path))) {
            send(out, 200, "text/html; charset=utf-8", Page.HTML);
            return;
        }
        if ("GET".equals(r.method) && ("/console".equals(r.path) || "/console.html".equals(r.path))) {
            try (java.io.InputStream a = svc.getAssets().open("console.html")) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int n;
                while ((n = a.read(buf)) > 0) bo.write(buf, 0, n);
                send(out, 200, "text/html; charset=utf-8", bo.toString("UTF-8"));
            }
            return;
        }
        if (!r.path.startsWith("/api/v1/")) { json(out, 404, err("not_found", "ありません")); return; }
        if (!authorized(r)) { json(out, 401, err("unauthorized", "APIキーまたはPINが違います")); return; }

        String p = r.path.substring("/api/v1".length());
        JSONObject in = parseBody(r);
        String who = "api " + r.remote;
        switch (r.method + " " + p) {
            case "GET /status":
                json(out, 200, svc.snapshot());
                return;
            case "GET /display": {
                JSONObject st = svc.snapshot().optJSONObject("status");
                JSONObject o = new JSONObject();
                o.put("text", st == null ? JSONObject.NULL : st.optString("ram"));
                o.put("valid", st != null && st.optInt("valid") == 15);
                o.put("state", st == null ? JSONObject.NULL : st.optString("display"));
                o.put("keys", st == null ? JSONObject.NULL : st.optString("keys"));
                json(out, 200, o);
                return;
            }
            case "GET /events": {
                int limit = 100;
                try { String v = queryParam(r.query, "limit"); if (v != null) limit = Math.max(1, Math.min(300, Integer.parseInt(v))); } catch (Exception ignored) { }
                JSONObject o = new JSONObject();
                o.put("events", svc.eventsJson(limit));
                json(out, 200, o);
                return;
            }
            case "POST /stock": {
                // {"set": n}  stock becomes n (also clears an error)  |  {"add": n}  refill n
                if (in.has("set")) { reply(out, svc.sendCommand("RECONCILE " + in.optInt("set", -1), who)); return; }
                if (in.has("add")) { reply(out, svc.sendCommand("ADD " + in.optInt("add", -1), who)); return; }
                json(out, 400, err("bad_request", "set か add を指定してください"));
                return;
            }
            case "POST /press": {
                // {"key": "ok"|"minus"|"plus"|"back"|1..4, "ms": 300}
                int k = keyNumber(in.opt("key"));
                int ms = in.optInt("ms", 300);
                if (k < 1) { json(out, 400, err("bad_request", "key は ok/minus/plus/back か 1〜4")); return; }
                reply(out, svc.sendCommand("PRESS " + k + " " + ms, who));
                return;
            }
            case "POST /key": {
                // {"key": "1"}  ESP types this key as a USB keyboard (ETV: 1 = payment, 2 = dispense)
                String k = in.optString("key").trim().toUpperCase(Locale.ROOT);
                if (!k.matches("[0-9A-Z]")) { json(out, 400, err("bad_request", "key は 0〜9 か A〜Z の1文字")); return; }
                reply(out, svc.sendCommand("KEY " + k, who));
                return;
            }
            case "POST /hidauto":
                // {"enabled": true}  send 1 on payment and 2 on handle turn automatically
                reply(out, svc.sendCommand("HIDAUTO " + (in.optBoolean("enabled", false) ? 1 : 0), who));
                return;
            case "POST /pause":
                reply(out, svc.sendCommand("PAUSE " + (in.optBoolean("paused", true) ? 1 : 0), who));
                return;
            case "POST /command":
                // raw ESP command, limited to the allow-list in GachaService.ALLOWED
                reply(out, svc.sendCommand(in.optString("cmd"), who));
                return;
            case "GET /config":
                json(out, 200, svc.configJson());
                return;
            case "POST /config":
                // {"webhookUrl": "http://..."}  ("" to turn it off)
                if (in.has("webhookUrl")) {
                    String u = in.optString("webhookUrl");
                    if (!u.isEmpty() && !(u.startsWith("http://") || u.startsWith("https://"))) {
                        json(out, 400, err("bad_request", "webhookUrl は http:// か https:// で始めてください"));
                        return;
                    }
                    svc.setWebhookUrl(u);
                }
                json(out, 200, svc.configJson());
                return;
        }
        json(out, 404, err("not_found", "ありません: " + r.method + " " + r.path));
    }

    private boolean authorized(Req r) {
        String key = svc.apiKey();
        String auth = r.header("authorization");
        if (auth.startsWith("Bearer ") && auth.substring(7).trim().equals(key)) return true;
        if (r.header("x-api-key").equals(key)) return true;
        return !r.header("x-pin").isEmpty() && r.header("x-pin").equals(svc.pin());
    }

    private static int keyNumber(Object k) {
        if (k instanceof Number) { int n = ((Number) k).intValue(); return n >= 1 && n <= 4 ? n : -1; }
        if (k == null) return -1;
        switch (k.toString().toLowerCase(Locale.ROOT)) {
            case "ok": case "1": return 1;
            case "minus": case "-": case "2": return 2;
            case "plus": case "+": case "3": return 3;
            case "back": case "4": return 4;
        }
        return -1;
    }

    private static JSONObject parseBody(Req r) {
        String b = r.body == null ? "" : r.body.trim();
        try {
            if (b.startsWith("{")) return new JSONObject(b);
            JSONObject o = new JSONObject();
            for (Map.Entry<String, String> e : parseForm(b).entrySet()) o.put(e.getKey(), e.getValue());
            return o;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private void reply(OutputStream out, String error) throws Exception {
        if (error == null) {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("note", "ESPに送りました。結果は /api/v1/events か status で確認できます");
            json(out, 200, o);
        } else {
            json(out, 409, err("rejected", error));
        }
    }

    private static JSONObject err(String code, String msg) {
        JSONObject o = new JSONObject();
        try { o.put("ok", false); o.put("error", code); o.put("message", msg); } catch (Exception ignored) { }
        return o;
    }

    private static String queryParam(String q, String name) throws Exception {
        return parseForm(q).get(name);
    }

    private static Map<String, String> parseForm(String s) throws Exception {
        Map<String, String> m = new HashMap<>();
        if (s == null) return m;
        for (String kv : s.split("&")) {
            int e = kv.indexOf('=');
            if (e <= 0) continue;
            m.put(URLDecoder.decode(kv.substring(0, e), "UTF-8").toLowerCase(Locale.ROOT),
                  URLDecoder.decode(kv.substring(e + 1), "UTF-8"));
        }
        return m;
    }

    private static String readLine(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) >= 0) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > 8192) return null;
        }
        if (c < 0 && b.size() == 0) return null;
        return b.toString("UTF-8");
    }

    private static void json(OutputStream out, int code, JSONObject o) throws Exception {
        send(out, code, "application/json; charset=utf-8", o.toString());
    }

    private static void send(OutputStream out, int code, String type, String body) throws Exception {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        String status;
        switch (code) {
            case 200: status = "OK"; break;
            case 204: status = "No Content"; break;
            case 400: status = "Bad Request"; break;
            case 401: status = "Unauthorized"; break;
            case 404: status = "Not Found"; break;
            case 409: status = "Conflict"; break;
            default: status = "Error";
        }
        String head = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + b.length + "\r\n"
                + "Cache-Control: no-store\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Headers: Content-Type, Authorization, X-Api-Key, X-Pin\r\n"
                + "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Private-Network: true\r\n"
                + "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(b);
        out.flush();
    }
}
