package jp.gacha.stock;

/** Which one-shot effect to show. Each effect plays once per transaction and runs to its end. */
final class EffectLatch {
    static final int NONE=0, PAYMENT=1, DISPENSE=2;
    private int active=NONE, played;

    int update(StorefrontState.View v){
        if(v==StorefrontState.View.IDLE){
            // A dispense clip may outlast the result screen; anything else ends with the transaction.
            if(active!=DISPENSE)active=NONE;
            played=0;
        }else if(v==StorefrontState.View.FAILED||v==StorefrontState.View.UNKNOWN){
            active=NONE;
        }else{
            int want=v==StorefrontState.View.APPROVED?PAYMENT:
                v==StorefrontState.View.DISPENSING||v==StorefrontState.View.REPORTED?DISPENSE:NONE;
            if(want==PAYMENT&&(played&1<<DISPENSE)!=0)played=0; // next sale without an idle gap
            if(want!=NONE&&(played&1<<want)==0){played|=1<<want;active=want;}
        }
        return active;
    }
    void finished(){active=NONE;}
}
