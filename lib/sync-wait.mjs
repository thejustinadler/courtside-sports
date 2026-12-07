const arms=[
  {x:116,y:64,a:-48},
  {x:284,y:64,a:48},
  {x:200,y:227,a:180}
];
// Original panel drawing inspired by a retro movie prop. All pulses are
// decorative and do not imply percent complete or actual feed progress.
function arm({x,y,a},i) {
  return `<g transform="translate(200 143) rotate(${a})" class="flux-arm flux-arm--${i}">
    <path d="M-11-108H11V-16H-11Z" fill="#352820" stroke="#84694a" stroke-width="2"/>
    <path d="M-5-102H5V-18H-5Z" fill="#a78950"/>
    <path d="M0-99V-23" stroke="#ffdb8d" stroke-width="4" stroke-linecap="round"/>
    <path d="M-11-96H11m-22 12H11m-22 12H11m-22 12H11m-22 12H11m-22 12H11" stroke="#221f1c" stroke-opacity=".78" stroke-width="2.5"/>
    <path class="flux-return" d="M0-20V-102" pathLength="1" fill="none" stroke="#fff0b0" stroke-width="6" stroke-linecap="round"/><g class="flux-pulse"><rect x="-9" y="-105" width="18" height="19" rx="3" fill="#ffc455" opacity=".52"/><path d="M0-103V-89" stroke="#fff3c3" stroke-width="6" stroke-linecap="round"/></g>
  </g><g transform="translate(${x} ${y})"><rect x="-15" y="-13" width="30" height="26" rx="5" fill="#6c5641" stroke="#dbb981" stroke-width="2"/><rect x="-9" y="-8" width="18" height="16" rx="3" fill="#29251f"/><path d="M-5 0h10" stroke="#f1cb86" stroke-width="3"/></g>`;
}
export function renderSyncWait() {
 return `<article class="panel waiting-center sync-wait sync-studio" role="status">
  <div class="sync-studio__inner">
   <div class="sync-studio__brand"><i aria-hidden="true"></i> COURTSIDE CONTROL ROOM</div>
   <h2>Getting in sync<span>.</span></h2>
   <p>Matching the scoreboard and plays to your TV delay.</p>
   <div class="sync-studio__monitor" aria-hidden="true">
    <div class="sync-studio__labels"><span><i></i>SCOREBOARD</span><span><i></i>PLAY FEED</span></div>
    <svg viewBox="28 2 344 266" focusable="false" aria-hidden="true">
     <defs>
      <linearGradient id="sync-steel" x2="1" y2="1"><stop stop-color="#585e5f"/><stop offset=".55" stop-color="#292d2c"/><stop offset="1" stop-color="#4b514f"/></linearGradient>
      <linearGradient id="sync-glass" x2="0" y2="1"><stop stop-color="#1f2424"/><stop offset="1" stop-color="#090d0a"/></linearGradient>
      <radialGradient id="sync-halo"><stop stop-color="#ffd287" stop-opacity=".65"/><stop offset="1" stop-color="#ffd287" stop-opacity="0"/></radialGradient>
     </defs>
     <rect x="36" y="10" width="328" height="250" rx="19" fill="url(#sync-steel)" stroke="#78807a" stroke-width="2"/>
     <rect x="54" y="29" width="292" height="211" rx="12" fill="url(#sync-glass)" stroke="#111713" stroke-width="5"/>
     <path d="M57 115V47Q57 33 71 33H247" fill="none" stroke="#bbc4b4" stroke-opacity=".17" stroke-width="3"/>
     <path d="M120 66Q97 38 78 63T79 119m201-53q23-28 42-3t-1 56M200 225v6" fill="none" stroke="#8e4238" stroke-width="4"/>
     <path d="M71 224h45m166 0h45" stroke="#505953" stroke-width="3" stroke-dasharray="4 3"/>
     <circle class="flux-halo" cx="200" cy="143" r="63" fill="url(#sync-halo)"/>
     ${arms.map(arm).join('')}
     <circle class="flux-ripple" cx="200" cy="143" r="28" fill="none" stroke="#ffdc92" stroke-width="2"/>
     <g class="flux-spark" transform="translate(200 143)" fill="none" stroke="#fff2c2" stroke-width="2" stroke-linecap="square">
      <path d="M-25-8h-8l-3-5h-8m18 26h-7l-5 6h-7m70-26h7l6-8h7m-16 30h8l3 5h8m-48-44v-6m0 53v7"/>
     </g>
     <g class="flux-vents" fill="#e4ac5c"><rect x="74" y="223" width="6" height="3"/><rect x="84" y="223" width="6" height="3"/><rect x="94" y="223" width="6" height="3"/><rect x="104" y="223" width="6" height="3"/><rect x="290" y="223" width="6" height="3"/><rect x="300" y="223" width="6" height="3"/><rect x="310" y="223" width="6" height="3"/><rect x="320" y="223" width="6" height="3"/></g>
     <circle cx="200" cy="143" r="20" fill="#332a20" stroke="#8c7455" stroke-width="2"/>
     <circle cx="200" cy="143" r="12" fill="#b39864"/>
     <g class="flux-core"><circle cx="200" cy="143" r="11" fill="#ffe0a1"/><circle cx="200" cy="143" r="5" fill="#fff7db"/></g>
     ${[[46,20],[354,20],[46,249],[354,249]].map(([x,y])=>`<g transform="translate(${x} ${y})"><circle r="4" fill="#202524" stroke="#94998e"/><path d="M-2 2l4-4" stroke="#94998e"/></g>`).join('')}
    </svg>
    <div class="sync-studio__monitor-foot"><span>FLUX SYNC</span><span>ALIGNING FEEDS</span></div>
   </div>
   <div class="sync-studio__foot">Coverage starts automatically.</div>
  </div>
 </article>`;
}
