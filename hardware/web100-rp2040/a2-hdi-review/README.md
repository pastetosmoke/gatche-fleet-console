# WEB100 A2 · 4-layer RP2040 board

This directory contains the KiCad source and JLCPCB files for the WEB100 A2 RP2040 daughterboard. The KiCad source and PCB Gerbers reflect the 2026-12-20 board revision. The earlier `WEB100-A2-HDI-KiCad-REVIEW-NOT-FOR-FAB.zip` is a historical 2026-12-17 review snapshot; use the `KiCad/` folder and current source ZIP below.

## Files

- `KiCad/`: editable project, board, schematics, project rules, custom symbols, and custom footprints. Open `KiCad/WEB100-A2-HDI-USB-REFINED-REVIEW.kicad_pro`.
- `WEB100-A2-HDI-KiCad-SOURCE-20261220.zip`: archive of the curated KiCad folder.
- `manufacturing/WEB100-A2-JLC-gerber-20261220.zip`: PCB Gerber and drill package for board fabrication.
- `manufacturing/WEB100-A2-JLC-BOM.csv`: JLCPCB assembly BOM, 20 grouped rows / 69 parts. All rows have LCSC part numbers: 11 Basic and 9 Extended component types.
- `manufacturing/WEB100-A2-JLC-CPL.csv`: top-side placement file with 69 parts. Rotations use the KiCad values.
- `checks/PRODUCTION-STATUS.md`: validation notes, counts, and remaining checks.
- `checks/SHA256SUMS.txt`: checksums for archives and manufacturing CSV files.

## Assembly notes

J1 and J2 are the WEB100 mating through-hole headers, and J4 is the through-hole JST XH connector for Nayax. All three are intentionally excluded from both BOM and CPL and are intended for hand soldering. They can be separately quoted with JLCPCB through-hole assembly if desired.

Y1 is ABM8-272-T3, LCSC C20625731, 12 MHz with 10 pF load capacitance. It matches the 15 pF plus 1 kΩ oscillator network recorded for this circuit.

CPL rotations are exported as designed in KiCad. Component-family orientation conventions can differ in JLCPCB's preview. Check every polarity and pin 1 in the upload preview and the Confirm Parts Placement image before assembly approval.

## Manufacturing status and limits

The Gerber ZIP is for bare PCB fabrication. JLCPCB's DFM review has not been completed. The board review record reports eight vias inside SMD pads; decide whether to use filled and capped vias or move them before assembly. No order has been placed.

The project record reports a KiCad GUI DRC on 2026-12-20 with zero errors, zero warnings, zero unconnected items, and zero schematic parity issues. DRC was not rerun for this GitHub commit. The current board is four-layer; the 2026-12-20 review found no microvias, and all vias were through vias.
