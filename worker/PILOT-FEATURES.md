# M-01 Cloudflare test release

Restore the reference Sim Game Edition styling and WEB100 machine drawing from
`c5e0b01ac8b2e2ad20d54b23e03924c730c7a223` for seven routes (six have both
desktop and mobile views). Only one device, M-01, is represented. No demo
cabinets, sales amounts, payment histories, or media are substituted for data.
A stale or unknown reading never renders as zero. The WEB100 LED uses the
four characters of a complete RAM reading, including any menu prefix.

| Yesterday's LAN console | In the Cloudflare edition |
| --- | --- |
| Live status, ESP stock and cumulative sales, four-digit LED, button states, key count, uptime | Live telemetry when available; Android LAN credentials stay in the LAN console |
| WEB100 OK, −, ＋, BACK and press duration | Authenticated bounded commands (20–3000 ms); locked operations remain guarded |
| ETV keys 1–4, then 1 → 2 or 1 → 3 | Single keys; sequences require a capable relay, new ESP KEY result and matching key counter, then wait 0.8 s |
| ETV automatic key sending ON/OFF | Requires a capable APK and fresh, idle ESP with a numeric LED reading; can be tested in either direction without sending a key as a side effect |
| Set stock, add refill, pause/resume acceptance, DONE 5–600 s | Requires 0.9 trial relay and supported firmware; stock changes check existing quantity and require pause and a closed gate |
| Send/receive history and recent ESP history | Cloudflare request history, ESP stream (latest 50 exportable events/results), and local session log are separate |
| Raw console | STATUS, PRESS, KEY, PAUSE, HIDAUTO and DONE via individual typed operations only; unrestricted ESP/WEB100 writes are not exposed |
| Change webhook target / disable webhook | Remains in the authenticated Android LAN console. Cloudflare does not accept new external destinations |
| ETV screenshot | On demand upon operator click in 機体; validates PNG, no background capture, permits local download |

The UI does not equate an HTTP 202 or USB handoff with a device-side success.
The build intentionally does not alter the device's automatic state, stock,
WEB100 A007, pilot credentials, expiry, or installed software. Upgrading the
APK requires confirmation of the installed package/version/certificate and is
separate from deploying the Worker.

Rebuild the exact Worker module:
```sh
python3 fleet-console/restore_sim_pilot.py
python3 worker/build-dashboard-worker.py worker worker/dashboard-build/worker.js
node --test fleet-console/test-*.cjs worker/test-*.mjs
```
Tests are isolated with fixture data and do not contact an ETV/ESP.

## Operator layout

- Inventory uses the original route/stop and horizontal lane-card pattern for
  M-01. ESP quantity is live. Capacity, product name, and WEB100 A007 are
  explicitly unknown until known; no fabricated lane, denominator, or capsule
  fill is shown. The yellow refill control opens the established guarded input.
- The ETV capture button is inside the M-01 machine card. The device selector
  is explicit in the card action and modal. The pilot rejects screen requests
  for any other device; more devices will require per-device routing, data,
  authorization, and command delivery rather than a shared capture button.
- Home labels healthy connectivity neutrally. Action cards appear only for
  observed connectivity, dispense, inventory reconciliation or confirmed zero
  stock conditions. They show a concrete next step. Design-reference demo
  transactions and machine alerts are not included.

### Lane display profile

The pilot's M-01 lane 1 can store a product name (up to 48 Unicode characters)
and an optional positive capacity (1–9999 units) from Inventory. A blank is
explicitly unset. A gauge is computed from confirmed fresh ESP stock and the
configured capacity, not from WEB100 A007 or a physical count. The display
profile is stored under a separate Durable Object key and never changes device
stock, A007, acceptance, or the command queue. Writes require authentication,
same-origin JSON and the current revision. Reload before retrying a conflict.
