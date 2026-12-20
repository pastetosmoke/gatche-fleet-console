# WEB100 A2 · 4-layer RP2040 board

This directory contains the KiCad source and manufacturing files for the WEB100 A2 RP2040 daughterboard. The KiCad source reflects the 2026-12-20 board revision. The earlier `WEB100-A2-HDI-KiCad-REVIEW-NOT-FOR-FAB.zip` is kept as a historical 2026-12-17 review snapshot; use the `KiCad/` folder and the source ZIP below for the newer revision.

## Files

- `KiCad/`: editable project, board, schematics, project rules, custom symbols, and custom footprints. Open `KiCad/WEB100-A2-HDI-USB-REFINED-REVIEW.kicad_pro`.
- `WEB100-A2-HDI-KiCad-SOURCE-20261220.zip`: convenient archive of the complete curated KiCad folder.
- `manufacturing/WEB100-A2-JLC-gerber-20261220.zip`: PCB-only Gerber and drill package exported on 2026-12-20. It is the available upload candidate for a board-only quote.
- `manufacturing/BOM-JLC-PCBA-PRELIMINARY-NOT-ORDER-READY.csv` and `CPL-JLC-PCBA-TOP-PRELIMINARY-NOT-ORDER-READY.csv`: raw KiCad exports for review only. They are not a JLCPCB PCBA order package.
- `checks/PRODUCTION-STATUS.md`: verification status and open items.

## Verification and limits

The project record reports KiCad GUI DRC with zero errors, zero warnings, zero unconnected items, and zero schematic parity issues on 2026-12-20. The latest Gerber export was created afterward from the same board file; the KiCad board file hash is recorded in `checks/PRODUCTION-STATUS.md`. A new DRC was not run as part of this publication.

The Gerber package is for bare PCB fabrication only. JLCPCB's online DFM check has not been completed. Eight plated through vias are inside SMD pads; assess via filling/capping or move them before PCBA. The PCBA BOM export has 72 rows and all 72 LCSC part-number fields are blank. The placement export has 70 top-side rows; J1 and J2 are omitted as through-hole connectors. Component sourcing, BOM mapping, assembly exclusions, and final CPL alignment still require review. Do not use the preliminary BOM/CPL for assembly ordering.

Historical notes call the project “HDI”, but the 2026-12-20 board review found zero microvias; all 110 vias are through vias. The filename retains the historical project name.

## Board overview

- 4 copper layers, 32 × 56 mm outline, 1.6 mm target thickness.
- USB-C powered RP2040 daughterboard for WEB100; WEB100 5 V is not connected.
- No production order is represented by these files.
