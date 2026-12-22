package jp.gacha.stock;

import java.io.*;
import java.security.MessageDigest;

/** Offline store for one registered cabinet. Transport and UI are intentionally separate. */
final class SignageCache {
    enum Visibility { IDLE_CONFIRMED, BUSY, UNKNOWN }
    record Asset(String cabinet, long revision, String sha256, long bytes) {}
    record Installed(long revision, String sha256, long bytes) {}
    private static final long MAX_BYTES = 64L * 1024 * 1024;
    private final File root, pointer;
    private final String cabinet;

    SignageCache(File privateDirectory, String cabinet) throws IOException {
        if (cabinet == null || !cabinet.matches("M-(?:0[1-9]|[1-9]\\d{1,3})"))
            throw new IllegalArgumentException("cabinet ID");
        this.cabinet = cabinet;
        root = new File(privateDirectory, cabinet);
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("cache directory");
        pointer = new File(root, "current");
    }

    private static boolean valid(long revision, String hash, long bytes) {
        return revision > 0 && hash != null && hash.matches("[a-f0-9]{64}") && bytes > 0 && bytes <= MAX_BYTES;
    }

    private File blob(String hash) { return new File(root, hash + ".mp4"); }

    private Installed current() throws IOException {
        if (!pointer.exists()) return null;
        try (DataInputStream in = new DataInputStream(new FileInputStream(pointer))) {
            Installed i = new Installed(in.readLong(), in.readUTF(), in.readLong());
            if (!valid(i.revision(), i.sha256(), i.bytes()) || in.read() != -1)
                throw new IOException("invalid cache pointer");
            return i;
        }
    }

    /** Invoke only after device-authenticated manifest retrieval. The caller owns source. */
    synchronized boolean install(Asset asset, InputStream source) throws IOException {
        if (asset == null || !cabinet.equals(asset.cabinet()) || !valid(asset.revision(), asset.sha256(), asset.bytes()))
            throw new IllegalArgumentException("invalid asset assignment");
        Installed previous = current();
        if (previous != null && asset.revision() <= previous.revision()) {
            if (asset.revision() < previous.revision() || !asset.sha256().equals(previous.sha256()) || asset.bytes() != previous.bytes())
                throw new IOException("stale or contradictory revision");
            if (matches(blob(asset.sha256()), asset.bytes(), asset.sha256())) return false;
        }
        File target = blob(asset.sha256());
        File tmp = File.createTempFile("media-", ".part", root);
        File next = File.createTempFile("manifest-", ".part", root);
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                if (!verify(source, out, asset.bytes(), asset.sha256())) throw new IOException("invalid media length or hash");
                out.getFD().sync();
            }
            if (!matches(target, asset.bytes(), asset.sha256())) replace(tmp,target);
            try (FileOutputStream file = new FileOutputStream(next); DataOutputStream out = new DataOutputStream(file)) {
                out.writeLong(asset.revision());
                out.writeUTF(asset.sha256());
                out.writeLong(asset.bytes());
                out.flush();
                file.getFD().sync();
            }
            replace(next,pointer);
            File[] oldFiles=root.listFiles((d,n)->n.matches("[a-f0-9]{64}\\.mp4")&&!n.equals(target.getName()));
            if(oldFiles!=null)for(File old:oldFiles)old.delete();
            return true;
        } finally {
            tmp.delete();
            next.delete();
        }
    }

    synchronized File selected(Asset expected) throws IOException {
        Installed i=current();
        if(i==null || i.revision()!=expected.revision() || i.bytes()!=expected.bytes() || !i.sha256().equals(expected.sha256()))return null;
        File f=blob(i.sha256());
        return f.isFile() && f.length()==i.bytes()?f:null;
    }

    synchronized File playable(Visibility screen) throws IOException {
        if (screen != Visibility.IDLE_CONFIRMED) return null;
        Installed i = current();
        if (i == null) return null;
        File asset = blob(i.sha256());
        return asset.isFile() && asset.length() == i.bytes() ? asset : null;
    }

    /** Keep the previous file intact if same-directory atomic replacement fails. */
    static void replace(File source,File destination) throws IOException{
        try{NioReplace.run(source,destination);}
        catch(LinkageError legacyAndroid){
            // java.nio.file arrived in API 26; Android's legacy rename uses POSIX rename(2).
            if(!source.renameTo(destination))throw new IOException("cannot replace cached file",legacyAndroid);
        }
    }
    private static final class NioReplace {
        static void run(File source,File destination)throws IOException{
            java.nio.file.Files.move(source.toPath(),destination.toPath(),
                java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
    }

    static boolean matches(File file, long bytes, String hash) throws IOException {
        if (!file.isFile() || file.length() != bytes) return false;
        try (FileInputStream in = new FileInputStream(file)) { return verify(in, null, bytes, hash); }
    }

    static boolean verify(InputStream in, OutputStream out, long bytes, String expected) throws IOException {
        MessageDigest digest;
        try { digest = MessageDigest.getInstance("SHA-256"); }
        catch (java.security.NoSuchAlgorithmException ex) { throw new IOException(ex); }
        byte[] buffer = new byte[8192];
        long left = bytes;
        while (left > 0) {
            int n = in.read(buffer, 0, (int)Math.min(buffer.length, left));
            if (n <= 0) return false;
            left -= n;
            digest.update(buffer, 0, n);
            if (out != null) out.write(buffer, 0, n);
        }
        if (in.read() != -1) return false;
        StringBuilder actual = new StringBuilder(64);
        for (byte b : digest.digest()) actual.append(Character.forDigit((b >>> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return expected.equals(actual.toString());
    }
}
