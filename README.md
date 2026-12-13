# Gacha Fleet Console

ガチャ筐体1台向けの Cloudflare 直結テスト。Android の在庫アプリが Cloudflare Worker に署名付き HTTPS で接続するため、運転中に Windows や ngrok を中継する必要はありません。テスト版は技術要件の HTTPS 経路を用います。

- `worker/`: Worker、Durable Object、管理画面、ローカルの模擬テスト。
- `android/`: GachaStock 試験版の Android ソース。
- [`firmware/esp32/`](firmware/esp32/): ESP32-S3の制御ファームウェア、PlatformIO設定、ビルド手順。
- `artifacts/GachaStock-0.7-fleet-pilot.apk`: 試験用 Android APK（debug 署名）。署名やバージョンが異なる既設アプリの上書きはできません。
- `artifacts/SHA256SUMS.txt`: APK の SHA-256。

## テスト版でできること

在庫・ESP32接続・WEB100表示を閲覧。WEB100の4ボタン、ETVのキー1〜4を手動送信。ETVがAndroidの前面にある環境では、認証済みの画面から静止画を取得できます。指示の受付、USBへの送信、筐体の反応は別々です。画面取得は対応するテスト機の既存の権限に限り、ADBをWANに公開する機能はありません。

Cloudflare側からの在庫数やA007の専用書き込みAPIは、この版には含まれません。AndroidアプリのLAN用画面は別系統です。本番販売用ではありません。

## 開発・導入

- Worker の模擬テスト: `cd worker && node test-worker.mjs`。実機・ネットワークは使いません。
- Cloudflare: `worker/wrangler.json` の Worker 名とデプロイ先を自身のアカウントに合わせます。`VIEW_SECRET`、`REG_CODE`、`PILOT_EXPIRES` はデプロイ先の Secrets として管理してください。有効期限はタイムゾーン付きのISO 8601です。リポジトリには保存しません。
- Android: `android/` を Android Studio で開き、JDK 21、Android SDK 36、Gradle 8.13 を用意し、`assembleDebug` を実行します。署名鍵、SDKのローカルパス、認証情報は含みません。
- 直結を有効にする場合は、管理権限のあるテスト筐体のアプリ専用領域に `fleet-pilot.json` を設定します。キーは `url`（HTTPSのWorkerオリジン）と `code`（短期試験用の登録コード）です。機体の署名鍵は登録時にAndroid上で生成します。ファイルがなければ直結処理は開始しません。
