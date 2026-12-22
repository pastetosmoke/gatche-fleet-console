package jp.gacha.stock;

import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.HexFormat;

public class SignageCacheTest {
    static final SignageCache.Visibility IDLE = SignageCache.Visibility.IDLE_CONFIRMED;
    static SignageCache.Asset asset(String cabinet, long revision, byte[] b) throws Exception {
        return new SignageCache.Asset(cabinet, revision, HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b)), b.length);
    }
    static void check(boolean b) { if (!b) throw new AssertionError(); }
    static void fails(SignageCache c, SignageCache.Asset a, InputStream b) throws Exception {
        try { c.install(a,b); throw new AssertionError("accepted rejected asset"); }
        catch (IOException | IllegalArgumentException expected) {}
    }
    static InputStream in(byte[] b) { return new ByteArrayInputStream(b); }
    static byte first(SignageCache c) throws Exception { return Files.readAllBytes(c.playable(IDLE).toPath())[0]; }
    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("signage-test-");
        try {
            for (int i=2; i<=7; i++) {
                String id = "M-0"+i;
                var c = new SignageCache(dir.toFile(), id);
                check(c.playable(IDLE)==null);
                byte[] old = {(byte)i, 2}, fresh = {(byte)(10+i), 8, 9};
                var oldAsset = asset(id, 1, old);
                var newAsset = asset(id, 2, fresh);
                check(c.install(oldAsset, in(old)));
                check(!c.install(oldAsset, in(old)));
                check(c.playable(SignageCache.Visibility.BUSY)==null);
                check(c.playable(SignageCache.Visibility.UNKNOWN)==null);
                fails(c, newAsset, in(new byte[]{1,2,3}));
                fails(c, newAsset, in(new byte[]{fresh[0]}));
                fails(c, newAsset, in(new byte[]{fresh[0],8,9,10}));
                fails(c, newAsset, new InputStream(){ public int read() throws IOException { throw new IOException("connection lost"); }});
                check(first(c)==i);
                fails(c, asset("M-24",3,fresh), in(fresh));
                var restartOffline = new SignageCache(dir.toFile(), id);
                check(first(restartOffline)==i);
                check(restartOffline.install(newAsset, in(fresh)));
                fails(restartOffline, oldAsset, in(old));
                fails(restartOffline, asset(id,2,old), in(old));
                check(first(new SignageCache(dir.toFile(), id))==10+i);
            }
            System.out.println("PASS six isolated cabinet caches; idle guard, restart offline, corrupt/truncated/oversized/interrupted download, cross-cabinet and revision rejection");
        } finally {
            try (var paths = Files.walk(dir)) { for (var p : paths.sorted(java.util.Comparator.reverseOrder()).toList()) Files.delete(p); }
        }
    }
}
