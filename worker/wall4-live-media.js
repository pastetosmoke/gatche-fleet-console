export const slots = (state, builtin) => {
  const entries = {standby: state.plan, payment: state.effects?.paymentApproved, dispense: state.effects?.dispensing};
  return Object.fromEntries(Object.entries(entries).map(([slot, entry]) => [slot, entry?.sha256 ? {
    sha256: entry.sha256, durationMs: entry.durationMs, revision: entry.revision,
    members: (entry.members || []).map(m => typeof m === "string" ? m : m.id),
    startsAt: slot === "standby" ? entry.epochMs : null,
    builtin: entry.sha256 === builtin,
  } : null]));
};

export const panel = `<section class="pn live-wall-media" aria-label="配信中の映像">
  <h2>配信中の映像</h2>
  <p>Cloudflareの配信設定です。筐体での再生確認とは別です。</p>
  <p><a href="/groups">グループ設定・グループ別の待機映像</a></p>
  <p id="live-group-notice" hidden>グループ配信中です。ここに表示される待機映像はグループ配信のない台に適用されます。4台共通を差し替える前に、グループ配信を解除してください。</p>
  <div class="live-wall-grid">
    <article data-slot="standby"><h3>待機映像</h3><p data-info role="status">確認中…</p><button type="button" hidden>配信映像を再生</button><video hidden controls playsinline muted preload="none" aria-label="配信中の待機映像"></video><p data-error role="status" hidden></p></article>
    <article data-slot="payment"><h3>決済完了</h3><p data-info role="status">確認中…</p><button type="button" hidden>配信映像を再生</button><video hidden controls playsinline muted preload="none" aria-label="配信中の決済完了映像"></video><p data-error role="status" hidden></p></article>
    <article data-slot="dispense"><h3>排出</h3><p data-info role="status">確認中…</p><button type="button" hidden>配信映像を再生</button><video hidden controls playsinline muted preload="none" aria-label="配信中の排出映像"></video><p data-error role="status" hidden></p></article>
  </div>
</section>`;

export const assets = `<style>
.live-wall-media{flex:1 1 100%;min-width:0;padding:14px 16px;box-sizing:border-box;color:#1e1b3a}
.live-wall-media h2,.live-wall-media h3,.live-wall-media p{margin:0 0 6px}
.live-wall-media h2{font-size:1.15rem}.live-wall-media h3{font-size:1rem}
.live-wall-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px}
.live-wall-grid article{background:#f7f6ff;border:1px solid #c7c2e4;border-radius:10px;padding:10px;min-width:0;overflow-wrap:anywhere}
.live-wall-grid video{display:block;max-width:100%;max-height:230px;margin-top:8px;background:#161427}
.live-wall-grid video[hidden],.live-wall-grid button[hidden],.live-wall-grid p[hidden]{display:none}
.live-wall-grid button{font:inherit;padding:4px 10px;border:1px solid #403666;border-radius:8px;background:#fff;color:#1e1b3a;cursor:pointer}
.live-wall-grid [data-error]{color:#a22b46}
</style><script>
(() => {
  const endpoint = '/api/live-media';
  let requestId = 0, bound = new WeakSet();
  const state = new WeakMap();
  const clear = card => {
    const vid = card.querySelector('video');
    if (vid.hasAttribute('src')) {
      URL.revokeObjectURL(vid.getAttribute('src')); vid.removeAttribute('src'); vid.load();
    }
    vid.hidden = true;
    card.querySelector('[data-error]').hidden = true;
    card.querySelector('button').disabled = false;
  };
  async function play(card) {
    const item = state.get(card);
    if (!item) return;
    const button = card.querySelector('button'), vid = card.querySelector('video'), err = card.querySelector('[data-error]');
    if (vid.hasAttribute('src')) { vid.play().catch(() => {}); return; }
    button.disabled = true; err.hidden = true;
    try {
      const r = await fetch(endpoint + '/' + card.dataset.slot + '/' + item.sha256, {cache:'no-store'});
      if (!r.ok) throw Error();
      const blob = await r.blob();
      if (!card.isConnected || state.get(card)?.sha256 !== item.sha256) return;
      vid.src = URL.createObjectURL(blob); vid.hidden = false;
      vid.play().catch(() => {});
    } catch {
      if (state.get(card)?.sha256 === item.sha256) { err.textContent = '動画を読み込めませんでした。もう一度お試しください。'; err.hidden = false; }
    } finally { button.disabled = false; }
  }
  function render(data, failed) {
    document.querySelectorAll('.live-wall-grid [data-slot]').forEach(card => {
      if (!bound.has(card)) {
        const err = card.querySelector('[data-error]'), vid = card.querySelector('video');
        card.querySelector('button').addEventListener('click', () => play(card));
        vid.addEventListener('error', () => {
          if (vid.hasAttribute('src')) { clear(card); err.textContent = 'このブラウザーで動画を再生できません。'; err.hidden = false; }
        });
        bound.add(card);
      }
      const item = data?.[card.dataset.slot];
      if (state.get(card)?.sha256 !== item?.sha256) clear(card);
      state.set(card, item);
      const info = card.querySelector('[data-info]');
      const desc = failed ? '配信設定を取得できませんでした' : !item ? '未登録' : [
        item.startsAt > Date.now() ? '切り替え待ち' : '登録済み',
        item.name || (item.builtin ? '内蔵映像' : '映像ID ' + item.sha256.slice(0, 12)),
        (item.durationMs / 1000).toFixed(1) + '秒', 'rev' + item.revision,
        item.members.join('・'),
      ].filter(Boolean).join(' / ');
      if (info.textContent !== desc) info.textContent = desc;
      card.querySelector('button').hidden = !item;
    });
  }
  async function refresh() {
    const id = ++requestId;
    try {
      const r = await fetch(endpoint, {cache:'no-store'});
      if (!r.ok) throw Error();
      const {slots,groupCount} = await r.json();
      if (id === requestId) {
        const notice=document.getElementById("live-group-notice");
        if(notice)notice.hidden=!groupCount;
        render(slots, false);
      }
    } catch { if (id === requestId) render(null, true); }
  }
  // Screen 07 is mounted by the template runtime, so wait for its first render.
  addEventListener('DOMContentLoaded', () => {
    const begin = () => {
      if (!document.querySelector('.live-wall-grid [data-slot]')) return false;
      refresh(); return true;
    };
    if (!begin()) {
      const mount = new MutationObserver(() => { if (begin()) mount.disconnect(); });
      mount.observe(document.body, {childList:true, subtree:true});
    }
    addEventListener('wall4-media-changed', refresh);
    setInterval(() => { if (!document.hidden) refresh(); }, 20000);
  });
})();
</script>`;
