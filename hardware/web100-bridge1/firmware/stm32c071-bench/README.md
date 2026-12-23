# Bridge1 STM32C071 firmware 0.1 — ベンチ検証用
Bridge1 22×18 mm・Q1〜Q4実装版の USB CDC ACM と4ボタン駆動を確認する初期ファーム。製品リリースではない。Androidアプリ・決済・排出制御は変更していない。PA0/PA1 の CP/DAT と PA2〜PA5 の物理キー入力は生レベルの読出しのみ。CP/DAT のタイミング捕捉、表示デコード、実落下カウントは未実装。

| ボタン | MCU出力 | U1端子 |
|---|---|---|
| K1 / OK | PA6 | 12 |
| K2 / − | PB3 | 23 |
| K3 / ＋ | PB0 | 14 |
| K4 / BACK | PB1 | 15 |

出力 High はMOSFETをONにし、対応するWEB100 KラインをLowへ。K入力を直接GPIOで駆動しない。USBはPA11/PA12、内蔵HSIUSB48＋CRSでUSB SOFに同期。出力は設定前にLowをプリロードし、プルダウンを備えたPCBを前提とする。USBリセット、サスペンド、切断通知、DTR解除で駆動を止める。パルス終了はUSB処理とは独立した1 ms割り込み。CPUが全割り込みごと止まるような故障でのハードウェア保証はない。

## USB CDC テスト
DTRを上げ、ASCIIのLFまたはCRLFで1行ずつ送り、応答を待つ。評価用のTinyUSB例示VID/PID（CAFE:4001）であり、製品配布には割当済みVID/PIDが必要。既存アプリのEspressifフィルタとは別で、AndroidのCDC列挙・ドライバ・APK連携は未試験。

- PING → OK BRIDGE1 0.1
- LEVELS → OK RAW 000000 0 の形式。左から CP, DAT, K1_IN〜K4_IN。末尾は駆動出力がオンか（物理的な押下の確認ではない）。
- ARM BENCH → OK ARMED。5秒以内に1回の押下だけ許可する。
- PRESS 1 300 ～ PRESS 4 300 → OK ACCEPTED。対応する出力を300 msだけ駆動し、解除後150 msの待ち時間。押下中・待ち時間中は ERR BUSY、再アームなしは ERR DISARMED。成功応答は受付であり、押下・排出の実測ではない。
- STOP → OK OFF。直ちに解除し、再アームを要求する。

既存アプリと重なるのは PRESS の構文だけ。ARM、応答、機器選択はベンチ用で、アプリをそのまま接続して使う仕様ではない。

## 再ビルド
GNU Arm Embedded Toolchain（arm-none-eabi-gcc、newlib-nano）、Cコンパイラ、make、Git、Python 3 が必要。TinyUSBとそのSTM32ヘッダ/ベンダーライブラリは上流の固定版を取得し、このリポジトリには複製しない。

    git clone https://github.com/hathach/tinyusb.git ../tinyusb
    git -C ../tinyusb checkout --detach 3af1bec1a9161ee8dec29487831f7ac7ade9e189
    (cd ../tinyusb && python3 tools/get_deps.py stm32c0)
    make test
    make

検証時はGNU Arm 14.2.1。分離配置のDebian newlibでは Makefile の NEWLIB_FLAGS と LIBS でヘッダ、libc_nano、libnosys の場所を指定した。build/bridge1.hex と build/bridge1.bin を生成する。バイナリのリンク先はFlash 0x08000000（64 KiB）、RAM 0x20000000（24 KiB）。実基板や本番筐体への書き込みはしていない。

実機確認はWEB100をつながないテスト治具から。正常列挙、無操作時のLow、各出力の順序・300 ms・解除、リセット/切断中の非駆動を測ってから、実測に基づき次の段階へ進める。既存のWEB100、Nayax、アプリは本パッケージのテスト対象外。
