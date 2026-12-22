package jp.gacha.stock;

import static jp.gacha.stock.StorefrontState.View.*;

public class EffectLatchTest {
    static void eq(int a,int b){if(a!=b)throw new AssertionError(a+" != "+b);}
    public static void main(String[] args){
        EffectLatch l=new EffectLatch();
        eq(l.update(IDLE),0);
        eq(l.update(APPROVED),1);
        l.finished();
        eq(l.update(APPROVED),0);           // not replayed
        eq(l.update(DISPENSING),2);
        eq(l.update(VERIFYING),2);          // runs on while the result is checked
        eq(l.update(REPORTED),2);
        eq(l.update(IDLE),2);               // and past the result screen
        l.finished();
        eq(l.update(IDLE),0);
        eq(l.update(APPROVED),1);
        eq(l.update(IDLE),0);               // cancelled payment stops at once
        eq(l.update(APPROVED),1);
        eq(l.update(VERIFYING),1);
        eq(l.update(REPORTED),2);           // timeout path never showed DISPENSING
        eq(l.update(APPROVED),1);           // next sale preempts
        eq(l.update(FAILED),0);
        System.out.println("PASS");
    }
}
