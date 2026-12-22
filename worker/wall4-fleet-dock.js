// The Wall4 pages all use the existing Sim Game Edition dock. Add one native link.
export function fleetDock(html, active = false) {
  const start = '<nav class="dock" aria-label="画面切替">';
  const i = html.indexOf(start), j = html.indexOf('</nav>', i);
  if (i < 0 || j < 0) throw Error('Fleet Console navigation missing');
  const item = '<a class="dk'+(active?' dk-on':'')+'" href="/groups"'+(active?' aria-current="page"':'')+'>'+
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    '<rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M12 4v16M2 12h20"></path></svg>グループ設定</a>';
  return html.slice(0,j)+item+html.slice(j);
}

export function nativeGroupsDock(html) {
  const dock = html.match(/<nav class="dock" aria-label="画面切替">[\s\S]*?<\/nav>/)?.[0];
  if (!dock) throw Error('Fleet Console navigation missing');
  const markup=fleetDock(dock.replace('dk dk-on','dk').replace(' aria-current="page"','')
    .replaceAll('sc-camel-view-box','viewBox'),true);
  // Share the actual dock/anchor rules, not the rest of the dynamic page.
  const style=Array.from(html.matchAll(/\.dock\{[^}]*\}|\.dk(?:-on|-tag|:hover|:active)?\{[^}]*\}/g), m=>m[0]).join('');
  return '<style>'+style+'.dock .dk.dk-on{background:#ffdf67}</style>'+markup;
}
