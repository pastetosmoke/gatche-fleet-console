package jp.gacha.stock;

/** Epoch-to-playhead mapping using monotonic time, not the Android wall clock. */
final class WallTiming {
    private long server, anchor=-1, sampled=-1;
    private long rtt=Long.MAX_VALUE;
    synchronized boolean sample(long before,long after,long serverMs){
        if(before<0||after<before||after-before>1200||serverMs<1500000000000L||serverMs>4200000000000L)return false;
        long middle=middle(before,after);
        if(sampled<0||after-sampled>15000||after-before<=rtt+50){
            server=serverMs;anchor=middle;sampled=after;rtt=after-before;
        }
        return true;
    }
    // Measured on these cabinets: a slow exchange (0.5 s instead of 0.07 s) spends the extra time after
    // the server stamped its answer, so the stamp is never more than a short way up after the request left.
    private static long middle(long before,long after){return before+Math.min(after-before,100)/2;}
    /** How far this sample would move the clock, for the log. */
    synchronized long shift(long before,long after,long serverMs){
        return sampled<0?0:(serverMs-middle(before,after))-(server-anchor);
    }
    synchronized long position(long now,long epoch,long duration){
        if(sampled<0||now<sampled||now-sampled>600000||epoch<=0||duration<1000||duration>3600000)return -1;
        return continuingPosition(now,epoch,duration);
    }
    /** Once a slot has aired, keep its phase through a temporary loss of heartbeats. */
    synchronized long continuingPosition(long now,long epoch,long duration){
        if(sampled<0||now<sampled||epoch<=0||duration<1000||duration>3600000)return -1;
        long elapsed=server+(now-anchor)-epoch;
        return elapsed<0?-1:elapsed%duration;
    }
    static long drift(long actual,long desired,long duration){
        long d=Math.abs(actual-desired)%duration;
        return Math.min(d,duration-d);
    }
}
