# 複数実機の読み取り候補（本番未反映）

Cloudflareの実機用ブランチに対する差分。既存M-01の署名付き v1 経路、Durable Object 名、Android Keystore alias、Sim Game Edition の画面、受付・在庫・ETVの既存経路は置き換えない。公開検証版 Pages のブラウザー内データとは独立。

- 管理画面の既存認証で `/fleet` を開くと、機体カードを並べて店舗で絞り込める。機体別に初回待ち、接続・古い状態・通信断、管理在庫、LEDを表示。状態が古い場合は数量とLEDを消す。
- M-02〜M-24の追加分は、機体ごとに状態と署名鍵を分離する。追加機はまだ閲覧専用。画面撮影、在庫書き込み、受付ON/OFF、キー操作の命令を返さない。
- Android のアプリ専用領域の設定に任意の `cabinet` を追加。指定なしは従来どおり、指定ありの場合は機体IDを含む経路を署名し、その機体用のKeystore鍵で通信する。公開デモで使うQRを実機に流用しない。実機用QRの読み取り画面は別作業。
- Worker の `FLEET_CABINETS` は管理側のJSON配列。各行は `id`、`store`、`name`、`enrollmentHash`（固有のランダムな登録コードのSHA-256）、`enrollmentUntil`（初回登録だけ、残り5分以内のISO時刻）。実際の値や原文のコードはGitに置かない。登録後に機体が再起動した際は、同じ署名鍵で接続できる。既存の `PILOT_EXPIRES` は変更しない。
- 実機追加前の確認：Cloudflare稼働版とデプロイ候補の比較、同一アプリ署名・APKビルド、1台目を変更しないまま隔離した試験先で2台目から「登録 → 初回通知 → 再起動後の通知」を読み戻し。QR取り込みと遠隔操作は、その後の段階に分ける。

確認コマンド：`node worker/test-worker.mjs`、`node worker/test-nav-content.mjs`、`node worker/test-screen-ui.mjs`。4台／6台の署名付き通信は模擬端末の結果で、Android実機や既設のWorkerでは未検証。
