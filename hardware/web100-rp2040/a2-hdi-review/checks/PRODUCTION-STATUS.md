# JLCPCB files and verification status (2026-12-20)

## PCB fabrication

- KiCad board: `KiCad/WEB100-A2-HDI-USB-REFINED-REVIEW.kicad_pcb`.
- Gerber/drill ZIP: `manufacturing/WEB100-A2-JLC-gerber-20261220.zip`.
- Board SHA-256: `F165C86E426A1815B81FE18BEF6CE74EBB9355FFFAA70F14D8B46833728954B5`.
- The project record reports GUI DRC: 0 errors, 0 warnings, 0 unconnected items, and 0 schematic parity issues. DRC and JLCPCB DFM were not rerun for this GitHub commit.
- Board outline 32 × 56 mm, four copper layers. The 2026-12-20 review reports 110 through vias and no microvias.
- Eight SMD-pad-internal vias remain an assembly soldering concern; review filled/capped vias or a board revision.

## JLCPCB PCBA files

- `WEB100-A2-JLC-BOM.csv`: 20 grouped rows, total quantity 69; all LCSC fields are populated. Component type count: 11 Basic and 9 Extended.
- `WEB100-A2-JLC-CPL.csv`: 69 top-side placements. Rotations are KiCad's values; verify orientation in JLCPCB's preview and Confirm Parts Placement image.
- J1, J2, and J4 are through-hole parts intentionally absent from both BOM and CPL. They are designated for hand soldering. A separate through-hole assembly service could be quoted if wanted.
- Y1 is ABM8-272-T3 (LCSC C20625731), 12 MHz / 10 pF load capacitance, matching the circuit's 15 pF plus 1 kΩ network.

No PCB or PCBA order has been placed. Verify the uploaded JLCPCB BOM, placement preview, pin 1/polarity, and DFM result before approving production.
