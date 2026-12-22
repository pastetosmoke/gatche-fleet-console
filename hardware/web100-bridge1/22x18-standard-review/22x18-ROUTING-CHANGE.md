# Bridge1 22x18 routing change note (NOT FOR FAB)

- Unconnected: 0; KiCad PCB rule errors: 0; schematic/PCB parity errors: 0; schematic ERC errors: 0. Rule warnings remain; see validation.json and route-drc.json.
- J1/J2/J3 positions unchanged. R22 moved; optional K2 gate drive changed from STM32 PA7 (pin 13) to PB3 (pin 23). Update any future firmware pin mapping; do not enable the optional outputs before testing.
- U2 ESD ground brought onto a plated through via, and ground island tied back. No laser vias. USB D+/D- and CP/DAT trace geometry is unchanged relative to 22V45-2; this does not validate the reference plane or the ESD loop after the other routing changes.
- Review ground continuity and USB return paths, hole/track warnings, physical fit and assembly constraints before getting a build quote. Neither Android enumeration nor WEB100 hardware has been tested on this version. Do not order, fabricate or power from this review package.
