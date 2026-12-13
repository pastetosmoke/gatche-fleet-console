package jp.gacha.stock;

import android.content.Context;

import org.json.JSONObject;

/**
 * ETV連携の差し込み口。ETVの受け口（Intent・ローカルHTTP・CMSなど）が分かったらここに実装する。
 * 今は何もしない。
 *
 * 受け取るイベント（ESPから）:
 *   sale_started   … カウントダウン開始（支払い完了）
 *   countdown_end  … detail = "turned"（途中でハンドルを回した）/ "timeout"
 *   dispensed      … 排出成功とみなした（在庫が1減った）
 *   dispense_failed… FFFE表示（排出失敗）
 */
public final class EtvBridge {
    private EtvBridge() { }

    public static void onEvent(Context ctx, JSONObject ev) {
        // TODO: ETVへの合図
    }
}
