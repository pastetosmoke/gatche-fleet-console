package jp.gacha.stock;
public class StorefrontStateTest {
    static void eq(StorefrontState r,long now,StorefrontState.View v){
        if(r.view(now)!=v)throw new AssertionError("expected "+v+", got "+r.view(now));
    }
    public static void main(String[] args){
        var r=new StorefrontState();
        var unknown=StorefrontState.View.UNKNOWN; var idle=StorefrontState.View.IDLE;
        var verify=StorefrontState.View.VERIFYING; var reported=StorefrontState.View.REPORTED;
        eq(r,0,unknown);
        r.status(10,1,"idle",true,false,false); eq(r,10,idle);
        r.event(11,1,1,"dispensed","display"); eq(r,11,idle);
        r.event(12,1,2,"sale_started","paid"); eq(r,12,StorefrontState.View.APPROVED);
        r.event(13,1,3,"countdown_end","turned"); eq(r,13,StorefrontState.View.DISPENSING);
        r.event(14,1,4,"countdown_end","timeout"); eq(r,14,verify);
        r.event(15,1,5,"dispensed","display"); eq(r,15,reported);
        r.event(16,1,5,"dispense_failed","duplicate"); eq(r,16,reported);
        r.status(17,1,"failed",false,true,true); eq(r,17,StorefrontState.View.FAILED);
        r.status(18,2,"idle",true,false,false);
        r.event(19,1,6,"dispensed","old boot"); eq(r,19,idle);
        r.event(20,2,10,"sale_started","paid");
        r.event(21,2,12,"dispensed","skipped"); eq(r,21,unknown);
        r.status(22,2,"waiting",true,true,false); eq(r,22,StorefrontState.View.BUSY);
        r.event(23,2,13,"dispensed","unpaired"); eq(r,23,StorefrontState.View.BUSY);
        r.status(24,2,"idle",true,false,true); eq(r,24,unknown);
        r.status(25,2,"idle",true,false,false); eq(r,25,idle);
        r.event(26,2,14,"sale_started","paid");eq(r,5025,unknown);
        r.status(5026,2,"idle",true,false,false);
        r.event(5027,2,15,"dispensed","after stale");eq(r,5027,idle);
        r.reset(); eq(r,5030,unknown);
        System.out.println("PASS: no keyboard, orphan/replay/sequence gap, real start, countdown not success, failure, stale, same and new boot");
    }
}
