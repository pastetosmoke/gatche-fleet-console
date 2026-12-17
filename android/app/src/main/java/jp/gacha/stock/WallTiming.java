package jp.gacha.stock;

/** Epoch-to-playhead mapping using monotonic time, not the Android wall clock. */
final class WallTiming {
    private long server, anchor=-1, sampled=-1;
    private long rtt=Long.MAX_VALUE;
    synchronized boolean sample(long before,long after,long serverMs){
        if(before<0||after<before||after-before>1200||serverMs<1500000000000L||serverMs>4200000000000L)return false;
        long middle=before+(after-before)/2;
        if(sampled<0||after-sampled>15000||after-before<=rtt+50){
            server=serverMs;anchor=middle;sampled=after;rtt=after-before;
        }
        return true;
    }
    synchronized long position(long now,long epoch,long duration){
        if(sampled<0||now<sampled||now-sampled>600000||epoch<=0||duration<1000||duration>3600000)return -1;
        long elapsed=server+(now-anchor)-epoch;
        return elapsed<0?-1:elapsed%duration;
    }
    static long drift(long actual,long desired,long duration){
        long d=Math.abs(actual-desired)%duration;
        return Math.min(d,duration-d);
    }
}
