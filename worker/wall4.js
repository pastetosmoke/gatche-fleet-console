// 2x2 screensaver wall. Display only: cabinets on /device/v2 never receive commands.
import service from "./worker.js";
export { PilotCabinet } from "./worker.js";
import video from "./wall4.mp4";
import PAGES from "./wall4-pages.js";
import ASSETS from "./wall4-assets.json";
import { slots, panel, assets as liveAssets } from "./wall4-live-media.js";
import { UNITS } from "./wall4-ops.js";
import { groupsPath, wallCabinets } from "./wall4-group-store.js";
import { groupsPage } from "./wall4-groups-page.js";
import { fleetDock, nativeGroupsDock } from "./wall4-fleet-dock.js";
import { garageEnrollment } from "./wall4-garage-enrollment.js";
// The existing upload page is generated with the same encoder the group editor uses.
const kitStart = PAGES.upload.indexOf("window.wallKit=");
const kitEnd = PAGES.upload.indexOf("</script>",kitStart);
if(kitStart<0||kitEnd<0)throw Error("Wall4 encoder missing");
const packedKit = PAGES.upload.slice(kitStart,kitEnd);

export { OpsStore } from "./wall4-ops.js";
export { MediaStore } from "./wall4-media.js";

const DURATION_MS = 20000, START_DELAY_MS = 20000;
// IDs map to .136 .202 .207 .214; positions as seen on site.
const IDS = ["M-31", "M-32", "M-33", "M-34"];
const TILES = [[1, 1], [0, 1], [0, 0], [1, 0]]; // [col, row]
// Enrollment is only through one-time provision codes, so the roster hashes never open.
const spare = "M-35"; // not a Wall4 display position
const roster = ids => JSON.stringify(ids.map((id, i) => ({
  id, store: "wall4", name: "Screen " + (i + 1),
  enrollmentHash: (i + 1).toString(16).padStart(64, "0"), enrollmentUntil: "1970-01-01T00:00:00.000Z",
})));
const secretRE = /^[A-Za-z0-9_-]{32,96}$/;
const armed = env => secretRE.test(env.VIEW_SECRET || "") && secretRE.test(env.REG_CODE || "") &&
  env.VIEW_SECRET !== env.REG_CODE && Date.parse(env.PILOT_EXPIRES || "") > Date.now();
const reply = (status, body) => new Response(JSON.stringify(body), {status,
  headers: {"Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8"}});
const allowed = /^\/(?:login|signage|api\/v2\/signage(?:\/provision)?|home|restock|ledger|settle|garage|upload|groups|api\/groups(?:\/g(?:[1-9]|1[0-2])\/(?:reset|media(?:\/[0-9a-f]{64})?))?|assets\/[0-9a-f-]{36}|api\/live-media(?:\/(?:standby|payment|dispense)\/[0-9a-f]{64})?|api\/ops(?:\/act)?|api\/start|api\/media(?:\/reset)?|api\/effect\/(?:payment|dispense)(?:\/reset)?|device\/v2\/M-3[1-4]\/(?:claim|messages|media\/[a-f0-9]{64}))$/;

const uploadHeaders = (request, ms) => {
  const h = new Headers({"X-Duration-Ms": String(ms)});
  const name = request.headers.get("X-Video-Name");
  if (name && name.length <= 2400) h.set("X-Video-Name", name);
  return h;
};
const EFFECTS = {payment: "paymentApproved", dispense: "dispensing"};
const PREFIX = "fleet-wall/v1/", MAX_UPLOAD = 25 * 1024 * 1024;
let builtin;
const builtinSha = () => builtin ||= crypto.subtle.digest("SHA-256", video)
  .then(d => [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join(""));
const store = env => env.MEDIA.getByName("wall4");
const ask = (env, path, init) => store(env).fetch(new Request("https://store" + path, init));

const groupAsk = (env, path = "", init) =>
  env.PILOT.getByName("fleet-wall-controller-v1").fetch(new Request("https://store" + groupsPath + path, init));
const privateVideo = (body, size) => new Response(body,{headers:{
  "Content-Type":"video/mp4","Content-Length":String(size),"Cache-Control":"private,no-store",
  "X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin",
}});

// The wall code expects an R2-like bucket: the built-in video plus uploads kept in a Durable Object.
function bucket(env, sha256) {
  const find = async (key, withBody) => {
    const sha = key.slice(PREFIX.length);
    if (sha === sha256) return {size: video.byteLength, body: withBody ? video.slice(0) : null};
    const path = (withBody ? "/blob/" : "/meta/") + sha;
    let r = await ask(env, path);
    if (r.status === 404) r = await groupAsk(env, path);
    if (!r.ok) return null;
    return withBody ? {size: Number(r.headers.get("X-Size")), body: r.body} : r.json();
  };
  return {head: k => find(k, false), get: k => find(k, true), put: async () => { throw new Error("use /api/media"); }};
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    const enroll = env.WALL4_NEW_CABINET_QR === "1";
    const displayIds=wallCabinets(env).map(x=>x.id);
    const extDevice=/^\/device\/v2\/(M-\d{2})\/(?:claim|messages|media\/[a-f0-9]{64})$/.exec(path);
    const extraRoute = path === "/signage/qr-reader.js" || path === "/api/garage/enrollment" ||
      (enroll && (/^\/api\/v2\/signage\/pair(?:-check)?$/.test(path) ||
        /^\/device\/v2\/M-35\/(?:claim|messages)$/.test(path)));
    if ((!allowed.test(path) && !extraRoute && !displayIds.includes(extDevice?.[1])) || url.search) return reply(404, {ok: false, error: "not_available"});
    // Fonts and UI runtime shared by the screens; nothing private.
    if (path.startsWith("/assets/")) {
      const asset = ASSETS[path.slice(8)];
      if (!asset) return reply(404, {ok: false, error: "not_available"});
      return new Response(Uint8Array.from(atob(asset.data), c => c.charCodeAt(0)), {headers: {
        "Content-Type": asset.mime, "Cache-Control": "public,max-age=86400", "X-Content-Type-Options": "nosniff"}});
    }
    if (!armed(env)) return reply(503, {ok: false, error: "not_armed"});
    const sha256 = await builtinSha();
    const inner = {...env, FLEET_CABINETS:roster(enroll && !displayIds.includes(spare) ? [...displayIds,spare] : displayIds), DEVICE_PAIRING:enroll ? "1" : "0",
      PAIR_CABINET:spare, WALL_MEDIA:bucket(env,sha256)};
    const plan = url.origin + "/api/v2/signage";
    // Admin session check, reusing the wall service.
    const admin = () => service.fetch(new Request(plan, {headers: {Cookie: request.headers.get("Cookie") || ""}}), inner);

    if(path === "/api/garage/enrollment"){
      if(request.method !== "GET")return reply(405,{ok:false,error:"method_not_allowed"});
      const session=await admin();
      if(!session.ok)return session;
      if(!enroll)return reply(200,{ok:true,enabled:false});
      const result=await env.PILOT.getByName("fleet-v2:"+spare).fetch(new Request("https://store/internal/wall/enrollment-state"));
      if(!result.ok)return reply(503,{ok:false,error:"status_unavailable"});
      const {registered,pending}=await result.json();
      return reply(200,{ok:true,enabled:true,cabinet:spare,registered:!!registered,pending:!!pending});
    }
    if(path === "/signage/qr-reader.js"){
      if(request.method !== "GET")return reply(405,{ok:false,error:"method_not_allowed"});
      return service.fetch(request,{...inner,DEVICE_PAIRING:"1"});
    }
    if(enroll && path === "/api/v2/signage/provision"){
      // The existing operator-issued code stays scoped to the original roster.
      return service.fetch(request,{...inner,DEVICE_PAIRING:"0",FLEET_CABINETS:roster(displayIds)});
    }
    const ops = (p, init) => env.OPS.getByName("wall4").fetch(new Request("https://store" + p, init));
    const page = path === "/groups" ? groupsPage.replace("<!--WALL_KIT-->", () => "<script>" + packedKit + "</script>")
      .replace("<!--FLEET_NAV-->", () => nativeGroupsDock(PAGES.garage)) : PAGES[path.slice(1)];
    if (path === "/api/groups" || path.startsWith("/api/groups/")) {
      const session = await admin();
      if (!session.ok) return session;
      const suffix = path.slice("/api/groups".length);
      if (request.method === "GET" && !suffix) return groupAsk(env);
      const get = /^\/(g(?:[1-9]|1[0-2]))\/media\/([0-9a-f]{64})$/.exec(suffix);
      if (request.method === "GET" && get) {
        const state = await (await groupAsk(env)).json();
        if (!state.active?.some(a => a.id === get[1] && a.sha256 === get[2]))
          return reply(404,{ok:false,error:"not_available"});
        const file = await groupAsk(env,"/blob/"+get[2]);
        return file.ok ? privateVideo(file.body,file.headers.get("X-Size")) : file;
      }
      if (request.method !== "POST" || get) return reply(405,{ok:false,error:"method_not_allowed"});
      if (request.headers.get("Origin") !== url.origin) return reply(403,{ok:false,error:"origin_required"});
      if (suffix.endsWith("/media")) {
        const length=Number(request.headers.get("Content-Length")), ms=Number(request.headers.get("X-Duration-Ms"));
        if (!(length>=16&&length<=MAX_UPLOAD)) return reply(413,{ok:false,error:"size_1B_to_25MB"});
        if (!Number.isInteger(ms)||ms<1000||ms>120000) return reply(400,{ok:false,error:"invalid_duration"});
        const headers=uploadHeaders(request,ms);
        const validRev = x => /^\d{1,15}$/.test(x||"");
        for (const key of ["X-Group-Revision","X-Group-Active-Revision"]) {
          const value=request.headers.get(key);
          if(!validRev(value)) return reply(400,{ok:false,error:"invalid_revision"});
          headers.set(key,value);
        }
        headers.set("X-Common-Revision",String((await session.json()).plan?.revision||0));
        return groupAsk(env,suffix,{method:"POST",body:request.body,headers});
      }
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))
        return reply(400,{ok:false,error:"invalid_json"});
      const body=await request.text();
      if (body.length>4096) return reply(413,{ok:false,error:"too_large"});
      return groupAsk(env,suffix,{method:"POST",body,headers:{"Content-Type":"application/json"}});
    }
    if (path === "/api/live-media" || path.startsWith("/api/live-media/")) {
      if (request.method !== "GET") return reply(405, {ok: false, error: "method_not_allowed"});
      const session = await admin();
      if (!session.ok) return session;
      const planState = await session.json();
      const current = slots(planState,sha256);
      const [, , , slot, requested] = path.split("/");
      if (slot) {
        const entry = current[slot];
        if (!entry || entry.sha256 !== requested) return reply(404, {ok: false, error: "not_available"});
        const file = await inner.WALL_MEDIA.get(PREFIX + requested);
        if (!file) return reply(404, {ok: false, error: "not_available"});
        return new Response(file.body, {headers: {"Content-Type": "video/mp4", "Content-Length": String(file.size),
          "Cache-Control": "private,no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin"}});
      }
      await Promise.all(Object.values(current).filter(e => e && !e.builtin).map(async e => {
        const meta = await ask(env, "/meta/" + e.sha256);
        if (meta.ok) e.name = (await meta.json()).name || null;
      }));
      return reply(200, {ok: true, slots: current, groupCount:Object.keys(planState.groups?.active||{}).length});
    }
    if (page) {
      if (request.method !== "GET") return reply(405, {ok: false, error: "method_not_allowed"});
      if (!(await admin()).ok) return new Response(null, {status: 303, headers: {Location: "/login"}});
      const html = path === "/upload" ? page.replace("</head>", () => liveAssets + "</head>")
        .replace(/(<main [^>]+>)/, (_, tag) => tag + panel) : path === "/garage" ? garageEnrollment(page) : page;
      return new Response(path === "/groups" ? html : fleetDock(html), {headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private,no-store", "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
          "style-src 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; " +
          "img-src data: blob:; media-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
    }
    if (path === "/api/ops" || path === "/api/ops/act") {
      const session = await admin();
      if (!session.ok) return session;
      if (path === "/api/ops") return request.method === "GET" ? ops("/") : reply(405, {ok: false, error: "method_not_allowed"});
      if (request.method !== "POST") return reply(405, {ok: false, error: "method_not_allowed"});
      if (request.headers.get("Origin") !== url.origin) return reply(403, {ok: false, error: "origin_required"});
      const body = await request.text();
      if (body.length > 2000) return reply(413, {ok: false, error: "too_large"});
      return ops("/act", {method: "POST", body});
    }
    const device = /^\/device\/v2\/(M-3[1-4])\/(messages|media\/([a-f0-9]{64}))$/.exec(path);
    if (device) {
      // Heartbeat for the screens: only what an accepted, signed request shows.
      const copy = device[2] === "messages" && request.method === "POST" ? request.clone() : null;
      const response = await service.fetch(request, inner);
      const answer = copy && response.ok ? response.clone() : null;
      if (copy && response.ok && UNITS[device[1]]) ctx.waitUntil((async () => {
        const seen = {};
        if (copy) {
          seen.esp = !!(await copy.json().catch(() => null))?.state?.connected;
          seen.sha256 = (await answer.json().catch(() => null))?.signage?.sha256 || null;
        }
        await ops("/seen/" + device[1], {method: "POST", body: JSON.stringify(seen)});
      })());
      return response;
    }
    if (!/^\/api\/(?:start|media|effect)/.test(path)) {
      const response = await service.fetch(request, inner);
      if (path !== "/login" || response.status !== 303) return response;
      const headers = new Headers(response.headers);
      headers.set("Location", "/home");
      return new Response(null, {status: 303, headers});
    }

    if (request.method !== "POST") return reply(405, {ok: false, error: "method_not_allowed"});
    const session = await admin();
    if (!session.ok) return session;
    if (request.headers.get("Origin") !== url.origin) return reply(403, {ok: false, error: "origin_required"});
    const effect = /^\/api\/effect\/(payment|dispense)(\/reset)?$/.exec(path);
    if (effect) {
      // A clip each cabinet plays once, only when it reports that step itself.
      const kind = EFFECTS[effect[1]];
      let clip = {sha256: null};
      if (effect[2]) {
        await ask(env, "/reset/" + kind, {method: "POST"});
      } else {
        const length = Number(request.headers.get("Content-Length")), ms = Number(request.headers.get("X-Duration-Ms"));
        if (!(length >= 16 && length <= MAX_UPLOAD)) return reply(413, {ok: false, error: "size_1B_to_25MB"});
        if (!Number.isInteger(ms) || ms < 1000 || ms > 30000) return reply(400, {ok: false, error: "effect_1_to_30_seconds"});
        const upload = uploadHeaders(request, ms);
        upload.set("X-Slot", kind);
        const saved = await ask(env, "/put", {method: "POST", body: request.body, headers: upload});
        if (!saved.ok) return saved;
        clip = {sha256: (await saved.json()).sha256, durationMs: ms, members: IDS};
      }
      const headers = new Headers({Cookie: request.headers.get("Cookie") || "", Origin: url.origin, "Content-Type": "application/json"});
      const saved = await service.fetch(new Request(plan + "/effects", {method: "POST", headers, body: JSON.stringify({
        kind, ...clip, expectedRevision: (await session.json()).effects?.[kind]?.revision || 0,
      })}), inner);
      return saved.ok ? reply(effect[2] ? 200 : 201, {ok: true, kind, sha256: clip.sha256}) : saved;
    }
    const current = await session.json();
    if (Object.keys(current.groups?.active||{}).length) return reply(409,{ok:false,error:"active_groups_exist"});
    if (path === "/api/media") {
      const length = Number(request.headers.get("Content-Length")), ms = Number(request.headers.get("X-Duration-Ms"));
      if (!(length >= 16 && length <= MAX_UPLOAD)) return reply(413, {ok: false, error: "size_1B_to_25MB"});
      if (!Number.isInteger(ms) || ms < 1000 || ms > 120000) return reply(400, {ok: false, error: "invalid_duration"});
      const saved = await ask(env, "/put", {method: "POST", body: request.body, headers: uploadHeaders(request, ms)});
      if (!saved.ok) return saved;
    } else if (path === "/api/media/reset") {
      await ask(env, "/reset", {method: "POST"});
    }

    const media = await (await ask(env, "/current")).json() || {sha256, durationMs: DURATION_MS};
    const epochMs = Date.now() + START_DELAY_MS;
    const headers = new Headers({Cookie: request.headers.get("Cookie") || "", Origin: url.origin, "Content-Type": "application/json"});
    const saved = await service.fetch(new Request(plan, {method: "POST", headers, body: JSON.stringify({
      sha256: media.sha256, epochMs, durationMs: media.durationMs,
      expectedRevision: current.plan?.revision || 0,
      members: IDS.map((id, i) => ({id, cols: 2, rows: 2, col: TILES[i][0], row: TILES[i][1]})),
    })}), inner);
    if (!saved.ok) return saved;
    return reply(path === "/api/media" ? 201 : 202, {ok: true, epochMs, sha256: media.sha256, cabinets: IDS});
  },
};
