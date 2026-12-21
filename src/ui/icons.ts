const paths={
  map:'<path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15"/>',
  drivers:'<circle cx="9" cy="8" r="3.6"/><path d="M2 20v-1a7 5 0 0 1 14 0v1M15 5a3.6 3.6 0 0 1 0 7m3 2a5 4 0 0 1 4 5v1"/>',
  cloud:'<path d="M7.3 18H6a4.8 4.8 0 0 1-.12-9.59A6.63 6.63 0 0 1 18.36 10 4 4 0 0 1 18 18Z"/>',
  shower:'<path d="M6 15.8a3.8 3.8 0 0 1-.16-7.6A6.38 6.38 0 0 1 18 9.6a3.1 3.1 0 0 1 .4 6.2M10 14l-2 4m7-4-3 6m6-2-1.5 3"/>',
  fog:'<path d="M4 8h7m4 0h4M2 12h4m4 0h12M5 16h9m4 0h2"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  enter:'<path d="M20 5v10H4m5-5-5 5 5 5"/>',
  play:'<path fill="currentColor" stroke="none" d="M5 3 21 12 5 21Z"/>',
  pause:'<path stroke-width="4" d="M8 4v16m8-16v16"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  minus:'<path d="M4 12h16"/>',
  settings:'<path d="m9.6 2-.5 2.7-2.1 1.2-2.5-.8L2 9.2 4 11v2l-2 1.9 2.5 4.2 2.5-.9 2.1 1.2.5 2.6h4.8l.5-2.6 2.1-1.2 2.5.9 2.5-4.2-2-1.9v-2l2-1.8-2.5-4.1-2.5.8-2.1-1.2-.5-2.7z"/><circle cx="12" cy="12" r="3.55"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM15 8a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  sun:'<circle cx="12" cy="12" r="4.4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  moon:'<path d="M20.9 14A9.2 9.2 0 0 1 10 3.1 9 9 0 1 0 20.9 14Z"/>',
  screen:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
  window:'<path d="M3 9h5V4m8 0v5h5M3 15h5v5m8 0v-5h5"/>',
  camera:'<path d="M3 7h4l1.6-3h6.8L17 7h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
  car:'<path d="M3 18v-6l2.5-6.4Q6 5 8 5h8q2 0 2.5.6L21 12v6H3Zm2-8h14M3.5 11 1 9.5m19.5 1.5L23 9.5M6 14h2m8 0h2M5 18v2m14-2v2"/>',
  key:'<rect x="1.5" y="5" width="21" height="14" rx="2"/><path d="M5 9h.4m2.9 0h.4m2.9 0h.4m2.9 0h.4m2.9 0h.4M5 12h.4m2.9 0h.4m2.9 0h.4m2.9 0h.4m2.9 0h.4M8 15h8"/>',
  gamepad:'<path d="M7 6h10c2 0 3 1 4 4l1 6c.3 3-2 4-4 2l-3-3H9l-3 3c-2 2-4.3 1-4-2l1-6c1-3 2-4 4-4ZM7.5 9v4m-2-2h4m6-1h.3m2 2h.3"/>',
  route:'<path d="M3 6Q5 2 19 4q4 1 2 5l-6 10q-3 4-6 0L3 9q-1-2 0-3Z"/><text x="12" y="14.3" fill="currentColor" stroke="none" font-size="10" font-family="Arial" font-weight="800" text-anchor="middle">38</text>',
  drop:'<path d="M3 5v14h18L3 5Zm10 0 8 6m0-5v5h-5"/>',
  watch:'<circle cx="12" cy="13.5" r="8"/><path d="M10 2h4m-2 1v2m7 3 1.7-1.8M12 13.5l3-4"/>',
  drift:'<path d="m17 3 3 4-6 6-4-5Z M10 12c-4 4 5 5-1 10M6 10c-4 5 4 7-1 10"/>',
  flag:'<path d="M4 22V3m0 1c5-4 10 4 16 0v10C14 18 9 10 4 14"/>',
  restart:'<path d="m4 5 .3 6.5L11 11M4.3 11.5A8.3 8.3 0 1 1 6 18"/>',
  check:'<path stroke-width="2.4" d="M3 12l6 6L21 5"/>',
  save:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  eye:'<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  gear:'<path d="M8 4v11q0 4 4 4t4-4V4M5 7l3-3 3 3m2 0 3-3 3 3"/>',
} as const
export type Icon=keyof typeof paths
export const svg=(name:Icon)=>`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`

// Original letters with 16-degree rake and clipped corners, drawn on a 72-unit grid.
export const logo=`<svg viewBox="0 0 457 82" class="logo" role="img" aria-label="Touge">
<g transform="translate(19 5) skewX(-15)" fill="currentColor" fill-rule="evenodd">
  <path d="M0 0H73V17H48V72H24V17H0Z"/>
  <path d="M89 0H137L147 10V59L134 72H85L74 61V13ZM101 17 97 21V52L100 55H120L124 51V20L121 17Z"/>
  <path d="M153 0H176V52L179 55H198L202 51V0H225V59L212 72H164L153 61Z"/>
  <path d="M244 0H306V17H258L254 21V52L257 55H282V44H266V29H305V60L293 72H242L231 61V13Z"/>
  <path d="M312 0H382V17H335V27H376V43H335V55H382V72H312Z"/>
</g>
<g transform="translate(399 5)">
  <path fill="#ff4827" d="M0 0H58V58H0Z" transform="translate(0 7)"/>
  <path d="M14 21v29m-6-20v20l12-3V29m7 1h22M35 16v14m1-8h10m-20 16h24m-15 0v17m1-12 11 7" transform="translate(0 0)" stroke="white" stroke-width="3.8" stroke-linecap="square" fill="none"/>
</g></svg>`
