# Fleet Console：ページ分割版

既存デモの一覧は公開しません。ホーム、在庫・補充、売上・取引履歴、精算・突合、機体台帳、映像配信、映像の登録を、それぞれページとして開きます。スマホ用の画面も6種類あります。ホームは機体概況と最近の操作、在庫はESP管理在庫、売上は累計販売数を表示します。照合・配信素材・アップロードの未接続機能は実行できません。

- **LAN**：配布ZIPを展開し `index.html` を開く。各画面は `pages/` の別HTML。登録枠は試験機 M-01 のみ。機体詳細で同じLANのAndroid URLとAPIキーを設定。キーはブラウザに保存し、共有PCでは「保存を消去」。接続できないときは「データなし」。未接続時に在庫・売上・LEDをサンプル値で補いません。決済金額と映像配信は未連携です。
- **Cloudflare**：`/console/home` など7つの認証付きルート。認証済みシェルが同一オリジンのAPIを扱い、ページ本体はサンドボックス付きiframeで隔離。試験管理者は共通PWの試験権限で、本番の店舗別権限ではありません。
- **自動キー**：LAN版は既存のAndroid API、Cloudflare版は対応APK 0.8からの署名済み機能宣言が必要。筐体が確実に待機中の場合だけ、利用者の確認操作で送信。起動・配信・接続時にONにしない。HTTP受付、端末からの応答、同じ起動中の新しい状態からの読み戻しは別。読み戻しは稼働中の値で、再起動後の保持や送信済みキーの取り消しを保証しません。Cloudflare版の在庫書き込みは対象外。
- **動画**：07は登録・配置／切り抜きのデザインページ、06は機体割り当て・配信のデザインページ。実ファイルのアップロード、変換、筐体の連屏はこの試験に含みません。

## 試験機1台版の生成（Python 3）
 
```bash
python3 fleet-console/single_cabinet.py --mode worker --out worker/assets/__fleet_pages
node --test worker/test-worker.mjs worker/test-nav-content.mjs
```
 
Cloudflareダッシュボードのエディタから配信する場合は、同じ13画面をJSモジュールに埋め込めます。環境変数やシークレットをファイルに含めず、既存の認証・期限・Durable Objectのバインディングを引き継ぎます。
 
```bash
python3 worker/build-dashboard-worker.py worker /tmp/worker.js
```
 
この生成ファイルは、既存Workerのソース更新用です。別Workerの新規作成や設定の取り込みは不要です。いずれの方式でも、公開前にローカルで認証とルートを確認してください。
 
## 元のデモレイアウト用の再現手順（Python 3）

```powershell
py -3 .\fleet-console\build.py --source "元のSim Game Edition.html" --output ".\lan-compiled.html" --mode lan
py -3 .\fleet-console\build.py --source "元のSim Game Edition.html" --output ".\worker-compiled.html" --mode worker
py -3 .\fleet-console\build_pages.py --lan-compiled ".\lan-compiled.html" --worker-compiled ".\worker-compiled.html" --output ".\fleet-build"
node .\fleet-console\test-live.cjs
node .\worker\test-worker.mjs
```

元のデモレイアウトは参照用です。この生成結果で試験機1台版の `worker/assets/__fleet_pages` を上書きしないでください。
