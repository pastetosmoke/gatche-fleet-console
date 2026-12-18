// Isolated one-cabinet Cloudflare acceptance test, never a sales worker.
import service from "./worker.js";
export { PilotCabinet } from "./worker.js";
import fixture from "./wall-fixture.json";
const bytes = Uint8Array.from(atob(fixture.body), c => c.charCodeAt(0));
const wallMedia = Object.freeze({
  head: async key => key === fixture.key ? { size: bytes.length } : null,
  get: async key => key === fixture.key ? { size: bytes.length, body: bytes.slice() } : null,
  put: async () => { throw new Error("Pilot asset is immutable"); },
});
const FLEET_CABINETS = JSON.stringify(Array.from({length:6}, (_, i) => ({
  id: "M-" + (i+22), store: "signage-pilot", name: i===0?"Physical cabinet":"Virtual tile "+(i+1),
  enrollmentHash: (i+1).toString(16).padStart(64,"0"), enrollmentUntil: "1970-01-01T00:00:00.000Z",
})));
const secretRE = /^[A-Za-z0-9_-]{32,96}$/;
const armed = env => secretRE.test(env.VIEW_SECRET||"") && secretRE.test(env.REG_CODE||"") &&
  env.VIEW_SECRET !== env.REG_CODE && Date.parse(env.PILOT_EXPIRES || "") > Date.now();
const noStore = {"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/healthz" && request.method === "GET" && !url.search) {
      const ready=armed(env);
      return new Response(ready ? "qr-v17 staging ready" : "qr-v17 staging not armed",
        {status:ready?200:503,headers:noStore});
    }
    const allowed = path === "/login" || path === "/signage" ||
      path === "/api/v2/signage" || path === "/api/v2/signage/provision" || path === "/signage/qr-reader.js" ||
      path === "/api/v2/signage/pair" || path === "/api/v2/signage/pair-check" ||
      /^\/device\/v2\/M-22\/(claim|messages|media\/[a-f0-9]{64})$/.test(path);
    if(!allowed || url.search) return new Response("not found",{status:404,headers:noStore});
    if (!armed(env)) {
      return new Response("qr-v17 staging not armed",{status:503,headers:noStore});
    }
    const response=await service.fetch(request, {...env,DEVICE_PAIRING:"1",PAIR_CABINET:"M-22",FLEET_CABINETS,WALL_MEDIA:wallMedia});
    if(path==="/login" && request.method==="POST" && response.status===303) {
      const headers=new Headers(response.headers);
      headers.set("Location","/signage");
      return new Response(null,{status:303,headers});
    }
    return response;
  },
};
