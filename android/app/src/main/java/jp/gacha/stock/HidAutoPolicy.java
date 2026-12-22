package jp.gacha.stock;

/** Fail closed on missing or malformed firmware status. No Android dependencies. */
final class HidAutoPolicy {
    private static final long MAX_AGE_MS = 5000;
    private HidAutoPolicy() {}

    static boolean capable(boolean open, long age, Object fw, Object current, Object sale,
                           Object pending, Object credit, Object menu) {
        return open && age >= 0 && age < MAX_AGE_MS && "0.4".equals(fw)
            && current instanceof Boolean && sale instanceof String && !((String)sale).isEmpty()
            && pending instanceof Boolean && credit instanceof Number && menu instanceof Boolean;
    }

    static String command(Object enabled, boolean open, long age, Object fw, Object current,
                          Object sale, Object pending, Object credit, Object menu) {
        if (!(enabled instanceof Boolean) || !capable(open, age, fw, current, sale, pending, credit, menu)
            || !"idle".equals(sale) || !Boolean.FALSE.equals(pending)
            || ((Number)credit).doubleValue() != 0 || !Boolean.FALSE.equals(menu)) return null;
        return Boolean.TRUE.equals(enabled) ? "HIDAUTO 1" : "HIDAUTO 0";
    }
}
