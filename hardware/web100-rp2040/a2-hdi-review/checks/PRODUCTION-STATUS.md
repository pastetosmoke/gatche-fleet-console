# Manufacturing readiness (2026-12-20)

## PCB fabrication

- KiCad board source: `KiCad/WEB100-A2-HDI-USB-REFINED-REVIEW.kicad_pcb`.
- Gerber/drill ZIP: `manufacturing/WEB100-A2-JLC-gerber-20261220.zip`.
- Source board SHA-256: `F165C86E426A1815B81FE18BEF6CE74EBB9355FFFAA70F14D8B46833728954B5`.
- Existing project record reports GUI DRC: 0 errors, 0 warnings, 0 unconnected items, 0 schematic parity issues. This commit did not rerun DRC or JLCPCB DFM.
- Board is 4-layer, 32 × 56 mm; latest note reports 110 through vias and no microvias.
- Eight SMD-pad-internal vias remain a PCBA soldering concern. Decide POFV or redesign and validate with JLCPCB.

## PCBA

The KiCad-generated BOM/CPL files are included as preliminary exports only:

- BOM: 72 rows; all 72 LCSC columns are empty.
- CPL: 70 top-side rows; J1 and J2 through-hole connectors are omitted.
- No component sourcing review or final assembly variant/exclusion review has been completed.

Do not use these preliminary files to place a PCBA order. Complete LCSC mapping, confirm quantities and DNPs, and reconcile the assembly placement list first.
