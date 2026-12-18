# Cabinet-origin registration QR (0.17 staging)

The Android cabinet's maintenance screen generates the QR and a manual code.
A signed-in FleetConsole operator reads the QR (camera or image), or types
the cabinet ID and code, then approves it. Codes expire after three minutes;
the cabinet proves possession of its ephemeral secret and claims with its own
signing key. A second key cannot replace an enrolled unit.

This branch targets only `gacha-wall-qr-staging` and isolated ID `M-22`.
The older M-02 test service and sales environments must not be updated.
Deploy with `npx wrangler@4.175.0 deploy --config worker/wrangler.wall-qr-staging.json`.
Set separate Cloudflare secrets `VIEW_SECRET` and `REG_CODE`, plus a limited
`PILOT_EXPIRES`; with any missing or expired, the worker is deliberately inert.
Secrets, signing materials, APK and privately shared Android assets are not
stored in this branch.

The Android overlay is review source, not a replacement in this repository's
older Android build. It applies to the separate 0.17 candidate and requires
the signage-only FleetPilot and private candidate build inputs.
