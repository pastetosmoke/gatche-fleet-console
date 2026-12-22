# Bridge1 | WEB100 USB interposer | 22 × 18 mm
**Review only. Do not fabricate, order, or power this review revision.**
- The left edge alone is extended by 2.00 mm; J1/J2/J3 positions and the other edges match the 20 × 18 mm review. Physical fit is not checked. No laser blind microvias.
- Revised minimum-function design, separate from the original RP2040 A5. No ESP32-S3, no RP2040, no radio, no separate flash or crystal.
- STM32C071G8U6 (64 KB flash, native USB FS device with SOF clock recovery). Controller uses PA11/PA12 for USB, PA0 for CP and PA1 for DAT; firmware and the target Android app are not part of this PCB review.
- Hardware path: Android USB-C (device CC1/CC2 resistors, USB ESD and USB-only 3.3 V) -> MCU -> six 1 kΩ + three Ioff Schmitt input buffers -> WEB100 K1–K4, DAT, CP. WEB100 connector shares ground but has no power or payment lines.
- K1–K4 separate optional low-side outputs: Q1–Q4 explicitly DNP for first article. Fit and activate only after electrical validation; do not disturb existing WEB100 or Nayax payment control.
- 22.00 × 18.00 mm nominal / 4 copper layers / 51 footprints including six alignment holes, test pads and unpopulated MOSFET footprints. SMD on both sides in this routing review. Exact fit of the mating connectors, plug travel and backside height still require measurements.
- KiCad copper segments: 1552, through vias: 107; unconnected airwires: 0. DRC errors by rule: {}. DRC warnings: {'track_not_centered_on_via': 6, 'hole_to_hole': 2, 'lib_footprint_mismatch': 45, 'nonmirrored_text_on_back_layer': 25}. Schematic parity checks: {'footprint_symbol_field_mismatch': 51, 'footprint_filters_mismatch': 13}. ERC: {}.
- Remaining gates: resolve applicable drill/track warnings and review the USB trace pair, 90 Ω stack-up and continuous return path; verify ESD placement, connector/header mechanical fit, backside component clearance, VBUS supply/decoupling, and DFM. QFN X-ray and sufficient panel size must be quoted separately.
- First acceptance before production: candidate firmware size and cold boot; Android 9 USB discovery/open and a read-only report; exact mock CP/DAT capture under concurrent USB load; confirm real signal voltages/edges/framing with K output unpopulated. No live sale is required.
- Sources: [STM32C071 datasheet](https://www.st.com/resource/en/datasheet/stm32c071gb.pdf) and [JLCPCB assembly capabilities](https://jlcpcb.com/capabilities/pcb-assembly-capabilities).
- No production files (Gerber/drill/BOM for order) are included. No supplier has been contacted or approved this board.

See [routing change notes](22x18-ROUTING-CHANGE.md), [KiCad checks](checks/), [copper preview](copper-preview.png), and the [review ZIP](Bridge1-22x18-0-REVIEW-NOT-FOR-FAB.zip).

## 試作前の確認 / 试产前确认

**今の段階は製造・実装レビュー（DFM）と試作見積もりのみ。発注や製造開始の承認ではありません。** 22×18 mmの通常4層版で、KiCadの未配線・基板DRCエラー・回路図ERCエラーは各0件ですが、警告への対応、現物への装着、通電動作は未確認です。

### 工場に依頼すること / 请工厂评审

- **基板加工：** レーザービアなしの4層板。貫通ビアの最小パッド径0.45 mm、最小ドリル径0.20 mm。特にKiCadの穴間隔警告2件を工場基準で照合し、該当箇所・必要な変更・推奨スタックアップを回答してもらう。
- **部品調達・実装：** 22×18 mmの両面SMT、STM32C071G8U6の指定品調達とQFN実装、USB-Cコネクタの実装に対応できるか。パネル化やX線検査の条件、最小ロット、試作費と納期を確認する。
- **書き込み・検査：** ファームウェアと検査仕様を別途渡した場合に、書き込み・検査を受託できるか確認する。初回は読み取り専用の試作を前提とし、Q1–Q4は未実装（DNP）。代替部品や設計変更は提案のみとし、承認前に進めない。

> 中文询价摘要：请先做四层板的可制造性及可装配性评审，并提供小批量样板报价，不安排生产。板尺寸为 22 × 18 mm，不使用激光盲孔，最小过孔焊盘直径 0.45 mm、最小钻孔直径 0.20 mm。请复核 KiCad 报告中的两处孔间距警告，并反馈可接受的工艺参数和需要修改的位置。请确认双面 SMT、STM32C071G8U6 采购与贴装、USB-C 装配、后续烧录与检验能力，以及拼板、X 光检验、起订量、费用和交期。首批只读样板不贴装 Q1–Q4；未经确认不得替换物料、修改设计或投产。

### 手元のWEB100 VER2.0で確認すること

- 電源を切り、実寸の非導電性ダミーを当てる。左に追加した2 mmと白いコネクタ、右の固定ネジ、基板裏の部品・配線に干渉しないか、高さとすき間を測る。
- 使用予定のUSB-Cプラグで、抜き差しの軌跡とケーブルの曲げスペースを確認する。写真の重ね合わせだけでは合否を決めない。
- **工場レビューと現物確認が両方通ってから少数試作へ進む。** 通電・Android USB認識・WEB100信号の確認は試作後に別途行い、量産可否と分けて判断する。
