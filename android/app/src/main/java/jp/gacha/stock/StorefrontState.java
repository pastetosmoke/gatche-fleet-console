package jp.gacha.stock;

/** Read-only display state. Never acknowledges, sends commands or changes stock. */
final class StorefrontState {
    enum View { UNKNOWN, IDLE, BUSY, APPROVED, DISPENSING, VERIFYING, REPORTED, FAILED }
    private long boot=-1, seq=-1, lastStatus=-1, resultUntil=-1;
    private boolean started;
    private View status=View.UNKNOWN, eventView=View.UNKNOWN;

    void reset() {
        boot=-1; seq=-1; lastStatus=-1; resultUntil=-1; started=false;
        status=View.UNKNOWN; eventView=View.UNKNOWN;
    }

    private void confidenceGap() {
        started=false; eventView=View.UNKNOWN; resultUntil=-1; status=View.UNKNOWN; lastStatus=-1;
    }

    void status(long now,long serialBoot,String sale,boolean ready,boolean pending,boolean blocked) {
        if(serialBoot<0) { reset(); return; }
        if(serialBoot!=boot) { reset(); boot=serialBoot; }
        if(lastStatus>=0 && (now<lastStatus || now-lastStatus>=5000)) confidenceGap();
        lastStatus=now;
        if("failed".equals(sale)) status=View.FAILED;
        else if(pending || "counting".equals(sale) || "candidate".equals(sale) || "waiting".equals(sale)) status=View.BUSY;
        else if("idle".equals(sale) && ready && !blocked) status=View.IDLE;
        else status=View.UNKNOWN;
    }

    void event(long now,long serialBoot,long sequence,String type,String detail) {
        if(serialBoot!=boot || boot<0 || sequence<0 || sequence<=seq) return;
        if(lastStatus<0 || now<lastStatus || now-lastStatus>=5000 || (seq>=0 && sequence!=seq+1)) {
            seq=sequence; confidenceGap(); return;
        }
        seq=sequence;
        if(("sale_started".equals(type) || "sale".equals(type)) && "paid".equals(detail)) {
            started=true; eventView=View.APPROVED; resultUntil=-1;
        } else if("countdown_end".equals(type) && started) eventView="turned".equals(detail)?View.DISPENSING:View.VERIFYING;
        else if("dispense_failed".equals(type) || "drop_error".equals(type)) {
            started=false; eventView=View.FAILED; resultUntil=now+5000;
        } else if("dispensed".equals(type) && started) {
            started=false; eventView=View.REPORTED; resultUntil=now+5000;
        } else if("display_normal".equals(type) || "stock_set".equals(type)) {
            if(!started) {eventView=View.UNKNOWN;resultUntil=-1;}
        }
    }

    View view(long now) {
        if(lastStatus<0 || now<lastStatus || now-lastStatus>=5000) return View.UNKNOWN;
        if(status==View.FAILED) return View.FAILED;
        if(resultUntil>now) return eventView;
        if(started) return eventView;
        return status;
    }
}
