# Fleet Console：ページ分割版

既存デモの一覧は公開しません。ホーム、在庫・補充、売上・取引履歴、精算・突合、機体台帳、映像配信、映像の登録を、それぞれページとして開きます。スマホ用の画面も6種類あります。

- **LAN**：配布ZIPを展開し `index.html` を開く。各画面は `pages/` の別HTML。機体一覧のM-01だけ実機。機体詳細で同じLANのAndroid URLとAPIキーを設定。キーはブラウザに保存し、共有PCでは「保存を消去」。接続できないときは「データなし」。他11台と売上金額・映像登録等はデモのままです。
- **Cloudflare**：`/console/home` など7つの認証付きルート。認証済みシェルが同一オリジンのAPIを扱い、ページ本体はサンドボックス付きiframeで隔離。試験管理者は共通PWの試験権限で、本番の店舗別権限ではありません。
- **自動キー**：LAN版は既存のAndroid API、Cloudflare版は対応APK 0.8からの署名済み機能宣言が必要。筐体が確実に待機中の場合だけ、利用者の確認操作で送信。起動・配信・接続時にONにしない。HTTP受付、端末からの応答、同じ起動中の新しい状態からの読み戻しは別。読み戻しは稼働中の値で、再起動後の保持や送信済みキーの取り消しを保証しません。Cloudflare版の在庫書き込みは対象外。
- **動画**：07は登録・配置／切り抜きのデザインページ、06は機体割り当て・配信のデザインページ。実ファイルのアップロード、変換、筐体の連屏はこの試験に含みません。

## ビルド（Python 3）

```powershell
py -3 .\fleet-console\build.py --source "元のSim Game Edition.html" --output ".\lan-compiled.html" --mode lan
py -3 .\fleet-console\build.py --source "元のSim Game Edition.html" --output ".\worker-compiled.html" --mode worker
py -3 .\fleet-console\build_pages.py --lan-compiled ".\lan-compiled.html" --worker-compiled ".\worker-compiled.html" --output ".\fleet-build"
node .\fleet-console\test-live.cjs
node .\worker\test-worker.mjs
```

`worker/assets/__fleet_pages` に `fleet-build/worker-assets/__fleet_pages` の13ファイルを置くと、Workerが各ルートで対応するページだけを返します。Cloudflareの機体登録・秘密値・既存試験の期限・端末更新はコードの公開では変わりません。実機や既存環境へ反映する前に、別環境で認証・ルート・署名済みAPK・操作結果を確認してください。
