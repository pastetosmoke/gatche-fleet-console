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
