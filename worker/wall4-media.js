// Uploaded videos, split into rows of at most 1 MiB. Keeps the current and previous wall video and both effect clips.
import { DurableObject } from "cloudflare:workers";
const CHUNK = 1024 * 1024, MAX = 25 * CHUNK;
const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json; charset=utf-8"}});

export class MediaStore extends DurableObject {
  async fetch(request) {
    const s = this.ctx.storage, [, action, sha] = new URL(request.url).pathname.split("/");
    if (action === "current") return json(200, await s.get("current") || null);
    if (action === "reset") { await s.delete(sha ? "effect:" + sha : "current"); return json(200, {ok: true}); }
    if (action === "meta" || action === "blob") {
      const meta = await s.get("meta:" + sha);
      if (!meta) return json(404, {ok: false});
      if (action === "meta") return json(200, {size: meta.size, name: meta.name || null});
      const out = new Uint8Array(meta.size);
      for (let i = 0; i * CHUNK < meta.size; i++) out.set(await s.get(`c:${sha}:${i}`), i * CHUNK);
      return new Response(out, {headers: {"X-Size": String(meta.size)}});
    }
    const data = new Uint8Array(await request.arrayBuffer());
    if (data.length < 16 || data.length > MAX || String.fromCharCode(...data.subarray(4, 8)) !== "ftyp") return json(400, {ok: false, error: "not_mp4"});
    const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map(b => b.toString(16).padStart(2, "0")).join("");
    const slot = request.headers.get("X-Slot"), current = await s.get("current");
    const previous = slot ? await s.get("previous") : current;
    for (let i = 0; i * CHUNK < data.length; i++) await s.put(`c:${sha256}:${i}`, data.slice(i * CHUNK, (i + 1) * CHUNK));
    let name = null;
    try {
      name = decodeURIComponent(request.headers.get("X-Video-Name") || "")
        .split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 180) || null;
    } catch { /* optional label */ }
    const prior = await s.get("meta:" + sha256);
    await s.put("meta:" + sha256, {size: data.length, name: name || prior?.name || null});
    const entry = {sha256, durationMs: Number(request.headers.get("X-Duration-Ms"))};
    await s.put(slot ? "effect:" + slot : "current", entry);
    if (!slot && previous) await s.put("previous", previous);
    const keep = new Set([sha256, previous?.sha256, current?.sha256]);
    for (const [, effect] of await s.list({prefix: "effect:"})) keep.add(effect.sha256);
    for (const [key, meta] of await s.list({prefix: "meta:"})) {
      const old = key.slice(5);
      if (keep.has(old)) continue;
      for (let i = 0; i * CHUNK < meta.size; i++) await s.delete(`c:${old}:${i}`);
      await s.delete(key);
    }
    return json(201, {ok: true, sha256});
  }
}
