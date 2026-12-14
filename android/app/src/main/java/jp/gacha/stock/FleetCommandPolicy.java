package jp.gacha.stock;

/** Small allow-list for authenticated pilot commands. No Android/JSON dependency. */
final class FleetCommandPolicy {
    private FleetCommandPolicy() {}

    interface Fields { Object get(String key); }

    static final class Decision {
        final String command, result;
        Decision(String command, String result) { this.command=command; this.result=result; }
    }

    private static boolean integer(Object v, long min, long max) {
        if (!(v instanceof Integer || v instanceof Long)) return false;
        long n=((Number)v).longValue();
        return n>=min && n<=max;
    }

    static boolean capable(String kind, boolean open, long age, Fields s) {
        if(s==null||!open||age<0||age>=5000||!"0.4".equals(s.get("fw"))
            || !integer(s.get("boot"),0,0xffffffffL) || !integer(s.get("mono"),0,0xffffffffL)
            || !(s.get("sale") instanceof String) || !(s.get("pending") instanceof Boolean)
            || !(s.get("menu") instanceof Boolean) || !integer(s.get("credit"),0,0xffffffffL)) return false;
        switch(kind) {
            case "stock":
                return integer(s.get("stock"),0,9999) && s.get("counted") instanceof Boolean
                    && s.get("storage") instanceof Boolean && s.get("audit") instanceof Boolean
                    && s.get("reconcile") instanceof Boolean;
            case "pause": return s.get("paused") instanceof Boolean;
            case "done": return integer(s.get("doneMs"),5000,600000);
            default: return false;
        }
    }

    static Decision command(String kind, Fields c, boolean open, long age, Fields s) {
        String serial;
        switch(kind) {
            case "stock":
                Object set=c.get("set"), add=c.get("add"), expected=c.get("expectedStock");
                if(!integer(expected,0,9999) || (set==null)==(add==null)
                    || (set!=null?!integer(set,0,9999):!integer(add,1,9999)))
                    return new Decision(null,"invalid_command");
                serial=set!=null?"RECONCILE "+set:"ADD "+add;
                break;
            case "pause":
                Object paused=c.get("paused");
                if(!(paused instanceof Boolean))return new Decision(null,"invalid_command");
                serial=Boolean.TRUE.equals(paused)?"PAUSE 1":"PAUSE 0";
                break;
            case "done":
                Object seconds=c.get("seconds");
                if(!integer(seconds,5,600))return new Decision(null,"invalid_command");
                serial="DONE "+seconds;
                break;
            default: return new Decision(null,"invalid_command");
        }
        if(!capable(kind,open,age,s)||!"idle".equals(s.get("sale"))||!Boolean.FALSE.equals(s.get("pending"))
            || !Boolean.FALSE.equals(s.get("menu")) || ((Number)s.get("credit")).longValue()!=0)
            return new Decision(null,"not_idle");
        if("stock".equals(kind)) {
            int current=((Number)s.get("stock")).intValue();
            if(current!=((Number)c.get("expectedStock")).intValue())return new Decision(null,"stale_stock");
            if(!Boolean.TRUE.equals(s.get("storage"))||!Boolean.TRUE.equals(s.get("paused"))
                || !Boolean.FALSE.equals(s.get("gate"))) return new Decision(null,"not_idle");
            Object add=c.get("add");
            if(add!=null){
                if(!Boolean.TRUE.equals(s.get("counted"))||!Boolean.FALSE.equals(s.get("audit"))
                    ||!Boolean.FALSE.equals(s.get("reconcile")))return new Decision(null,"not_idle");
                if(current+((Number)add).intValue()>9999)return new Decision(null,"invalid_command");
            }
        }
        return new Decision(serial,null);
    }
}
