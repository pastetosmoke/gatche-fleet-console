package jp.gacha.stock;

import java.net.URI;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** Parses scanned text as data only. The independently selected host is never learned from the QR. */
final class FleetEnrollment {
    static final String DEFAULT_HOST = "gacha-fleet-test-65bfab93ab.pastetosmoke.workers.dev";
    static final long MAX_TTL_MS = 5 * 60 * 1000L;
    private static final Pattern HOST = Pattern.compile("[a-z0-9-]{1,63}\\.[a-z0-9-]{1,63}\\.workers\\.dev");
    private static final Pattern DEVICE = Pattern.compile("M-(?:0[2-9]|[1-9]\\d{1,3})");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{32,96}");
    final String url, cabinet, code;
    final long expires;
    private FleetEnrollment(String url, String cabinet, String code, long expires) {
        this.url=url; this.cabinet=cabinet; this.code=code; this.expires=expires;
    }
    static String requireHost(String host) {
        if (host == null || !HOST.matcher(host).matches()) throw bad();
        return host;
    }
    static FleetEnrollment parseQr(String raw, String trustedHost, long now) {
        requireHost(trustedHost);
        if (raw == null || raw.length() > 1400) throw bad();
        URI in = URI.create(raw.trim());
        if (!"gachafleet".equals(in.getScheme()) || !"enroll".equals(in.getRawAuthority())
            || !"".equals(in.getRawPath()) || in.getRawFragment()!=null || in.getRawQuery()==null) throw bad();
        Map<String,String> fields = new HashMap<>();
        for (String pair : in.getRawQuery().split("&",-1)) {
            int eq=pair.indexOf('=');
            if (eq<=0 || fields.containsKey(pair.substring(0,eq))) throw bad();
            String k=pair.substring(0,eq);
            if (!"url".equals(k) && !"cabinet".equals(k) && !"code".equals(k) && !"expires".equals(k)) throw bad();
            fields.put(k, decode(pair.substring(eq+1)));
        }
        if (fields.size()!=4) throw bad();
        URI base=URI.create(fields.get("url"));
        if (!"https".equals(base.getScheme()) || !trustedHost.equals(base.getHost())
            || base.getRawUserInfo()!=null || base.getRawQuery()!=null || base.getRawFragment()!=null
            || (base.getPort()!=-1 && base.getPort()!=443)
            || (!"".equals(base.getRawPath()) && !"/".equals(base.getRawPath()))) throw bad();
        String exp=fields.get("expires");
        if (!exp.matches("[0-9]{1,15}")) throw bad();
        long expires=Long.parseLong(exp);
        if (expires <= now || expires-now > MAX_TTL_MS) throw bad();
        return fields(trustedHost, fields.get("cabinet"), fields.get("code"), expires);
    }
    // Manual entry still relies on the Worker's one-use and expiry check.
    static FleetEnrollment fromManual(String trustedHost, String cabinet, String code, long now) {
        return fields(requireHost(trustedHost),cabinet,code,now+MAX_TTL_MS);
    }
    private static FleetEnrollment fields(String host, String cabinet, String code, long expires) {
        if (cabinet == null || code == null || !DEVICE.matcher(cabinet).matches() || !TOKEN.matcher(code).matches()) throw bad();
        return new FleetEnrollment("https://"+host,cabinet,code,expires);
    }
    private static String decode(String value) {
        try {return URLDecoder.decode(value,"UTF-8");}
        catch (java.io.UnsupportedEncodingException e) {throw new AssertionError(e);}
    }
    private static IllegalArgumentException bad() {
        return new IllegalArgumentException("Invalid enrollment data");
    }
}
