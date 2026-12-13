package jp.gacha.stock;

import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

/** USB CDC link to the ESP32-S3 (USB-Serial/JTAG). Line based: each line from the ESP ends with \n. */
public class EspLink {
    public interface Listener {
        void onLine(String line);
    }

    public static final int VID_ESPRESSIF = 0x303A;

    private final UsbManager usb;
    private final Listener listener;
    private UsbDevice device;
    private UsbDeviceConnection conn;
    private UsbInterface dataIf;
    private UsbEndpoint epIn, epOut;
    private volatile boolean running;
    // diagnostics
    volatile int ctrlResult = -99, commIf = -1, dataIf_id = -1, epInAddr = -1, epOutAddr = -1;
    volatile long bytesIn, bytesOut, readCalls;

    public EspLink(UsbManager usb, Listener listener) {
        this.usb = usb;
        this.listener = listener;
    }

    public static UsbDevice find(UsbManager usb) {
        for (UsbDevice d : usb.getDeviceList().values()) {
            if (d.getVendorId() == VID_ESPRESSIF) return d;
        }
        return null;
    }

    public synchronized boolean isOpen() {
        return conn != null;
    }

    public synchronized UsbDevice device() {
        return device;
    }

    /** Opens the CDC data interface. DTR/RTS are left untouched so the ESP is not reset. */
    public synchronized String open(UsbDevice d) {
        close();
        UsbInterface found = null;
        UsbEndpoint in = null, out = null;
        for (int i = 0; i < d.getInterfaceCount() && found == null; i++) {
            UsbInterface itf = d.getInterface(i);
            if (itf.getInterfaceClass() != UsbConstants.USB_CLASS_CDC_DATA) continue;
            UsbEndpoint ei = null, eo = null;
            for (int e = 0; e < itf.getEndpointCount(); e++) {
                UsbEndpoint ep = itf.getEndpoint(e);
                if (ep.getType() != UsbConstants.USB_ENDPOINT_XFER_BULK) continue;
                if (ep.getDirection() == UsbConstants.USB_DIR_IN) ei = ep; else eo = ep;
            }
            if (ei != null && eo != null) { found = itf; in = ei; out = eo; }
        }
        if (found == null) return "CDCインターフェースが見つかりません";
        UsbDeviceConnection c = usb.openDevice(d);
        if (c == null) return "USBを開けません（許可がない可能性）";
        if (!c.claimInterface(found, true)) { c.close(); return "インターフェースを確保できません"; }
        // CDC SET_CONTROL_LINE_STATE: DTR=1, RTS=1 on the communication interface.
        // The ESP32-S3 TinyUSB CDC only sends while the host asserts both (same as a PC terminal).
        for (int i = 0; i < d.getInterfaceCount(); i++) {
            UsbInterface itf = d.getInterface(i);
            if (itf.getInterfaceClass() == UsbConstants.USB_CLASS_COMM) {
                c.claimInterface(itf, true);
                commIf = itf.getId();
                // SET_LINE_CODING 115200 8N1, then SET_CONTROL_LINE_STATE DTR|RTS
                byte[] lc = {(byte) 0x00, (byte) 0xC2, 0x01, 0x00, 0x00, 0x00, 0x08};
                c.controlTransfer(0x21, 0x20, 0, itf.getId(), lc, lc.length, 500);
                ctrlResult = c.controlTransfer(0x21, 0x22, 0x03, itf.getId(), null, 0, 500);
                break;
            }
        }
        device = d; conn = c; dataIf = found; epIn = in; epOut = out;
        dataIf_id = found.getId(); epInAddr = in.getAddress(); epOutAddr = out.getAddress();
        running = true;
        Thread t = new Thread(this::readLoop, "esp-read");
        t.setDaemon(true);
        t.start();
        return null;
    }

    private void readLoop() {
        byte[] buf = new byte[1024];
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        while (running) {
            UsbDeviceConnection c;
            UsbEndpoint in;
            synchronized (this) { c = conn; in = epIn; }
            if (c == null) break;
            int n = c.bulkTransfer(in, buf, buf.length, 500);
            readCalls++;
            if (n <= 0) continue;
            bytesIn += n;  // timeout (or unplugged: the service notices the device is gone)
            for (int i = 0; i < n; i++) {
                byte b = buf[i];
                if (b == '\n') {
                    String s = new String(line.toByteArray(), StandardCharsets.UTF_8).trim();
                    line.reset();
                    if (!s.isEmpty()) {
                        try { listener.onLine(s); } catch (Exception ignored) { }
                    }
                } else if (b != '\r' && line.size() < 8192) {
                    line.write(b);
                }
            }
        }
    }

    public synchronized boolean send(String cmd) {
        if (conn == null) return false;
        byte[] b = (cmd + "\n").getBytes(StandardCharsets.UTF_8);
        int n = conn.bulkTransfer(epOut, b, b.length, 1000);
        if (n > 0) bytesOut += n;
        return n == b.length;
    }

    public String diag() {
        return "comm=" + commIf + " data=" + dataIf_id + " in=0x" + Integer.toHexString(epInAddr) + " out=0x" + Integer.toHexString(epOutAddr)
                + " ctrl=" + ctrlResult + " rx=" + bytesIn + " tx=" + bytesOut + " reads=" + readCalls;
    }

    public synchronized void close() {
        running = false;
        if (conn != null) {
            try { conn.releaseInterface(dataIf); } catch (Exception ignored) { }
            conn.close();
        }
        conn = null;
        dataIf = null;
        device = null;
    }
}
