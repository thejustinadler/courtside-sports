import {renderHockeyBannerSkater} from './hockey-sprites.mjs';
import {verifiedTeamFinal} from './team-final.mjs';
// Only explicit status signals from the displayed (already delayed) snapshot.
// A stopped clock, period-end play, or a scheduled/final game is not a break.
export function surfaceBreak(game){
  if(game?.status!=='inprogress')return null;
  const status=String(game.scheduleStatus||'').toUpperCase(),label=String(game.statusLabel||'').trim();
  if(['NFL','NCAAF'].includes(game.league)&&(status==='STATUS_HALFTIME'||(!status&&/^halftime$/i.test(label))))return {kind:'halftime',key:`${game.id}:${game.league}:halftime`,label:'HALFTIME'};
  const period=/^P([1-9]\d*)$/.exec(game.period||'')?.[1];
  if(game.league!=='NHL'||!period)return null;
  const explicit=status==='STATUS_INTERMISSION'||(!status&&/^intermission$/i.test(label));
  // ESPN's captured P2 break uses End of Period plus an explicit matching
  // ordinal. Neither a 0:00 clock nor a period-end play is sufficient.
  const ordinal=period==='1'?'1st':period==='2'?'2nd':null;
  const ended=status==='STATUS_END_PERIOD'&&/^end of period$/i.test(label)&&ordinal&&new RegExp(`^End of ${ordinal} Period$`,'i').test(String(game.detail||'').trim());
  if((explicit||ended)&&Number(period)<3)return {kind:'intermission',key:`${game.id}:NHL:intermission:${period}`,label:'INTERMISSION'};
  return null;
}
// Duration of one decorative drive cycle, not the source-reported break.
export const SURFACE_BREAK_DURATION_MS=6400;
// Full-ice intermission pass. Stays in sync with the generated surface CSS.
export const ZAMBONI_CYCLE_MS=271798;
export const FULL_ICE_TRACK='M135,224 665.0,224.0 680.529,221.956 695.0,215.962 707.426,206.426 716.962,194.0 722.956,179.529 725.0,164.0 725.0,120.0 722.956,104.471 716.962,90.0 707.426,77.574 695.0,68.038 680.529,62.044 665.0,60.0 135.0,60.0 119.471,62.044 105.0,68.038 92.574,77.574 83.038,90.0 77.044,104.471 75.0,120.0 75.0,164.0 77.044,179.529 83.038,194.0 92.574,206.426 105.0,215.962 119.471,221.956 135.0,224.0 135,176 665.0,176.0 668.106,175.591 671.0,174.392 673.485,172.485 675.392,170.0 676.591,167.106 677.0,164.0 677.0,120.0 676.591,116.894 675.392,114.0 673.485,111.515 671.0,109.608 668.106,108.409 665.0,108.0 135.0,108.0 131.894,108.409 129.0,109.608 126.515,111.515 124.608,114.0 123.409,116.894 123.0,120.0 123.0,164.0 123.409,167.106 124.608,170.0 126.515,172.485 129.0,174.392 131.894,175.591 135.0,176.0 155,148 645.0,148.0 646.035,147.864 647.0,147.464 647.828,146.828 648.464,146.0 648.864,145.035 649.0,144.0 649.0,140.0 648.864,138.965 648.464,138.0 647.828,137.172 647.0,136.536 646.035,136.136 645.0,136.0 155.0,136.0 153.965,136.136 153.0,136.536 152.172,137.172 151.536,138.0 151.136,138.965 151.0,140.0 151.0,144.0 151.136,145.035 151.536,146.0 152.172,146.828 153.0,147.464 153.965,147.864 155.0,148.0';
export function renderFullIceZamboni(){
 return `<path class="full-ice-strip" d="${FULL_ICE_TRACK}" pathLength="1"/><g class="full-ice-cast"><g class="full-ice-driver"><g class="full-ice-facing"><g transform="scale(.78) translate(0 -160)">${renderRetroZamboni('#d88b45')}</g></g></g></g>`;
}

// Original 16-bit-era ice resurfacer, drawn on a two-unit pixel grid.
// Keep the drive wrapper, rink anchor and original 76 x 68 artwork envelope.
// Motion and intermission lifecycle remain owned by SurfaceBreakPlayer/CSS.
export function renderRetroZamboni(colour='#d94d5e'){
  const paint=/^#[0-9a-f]{6}$/i.test(colour)?colour:'#d94d5e';
  return `<g class="zamboni-wake" aria-hidden="true">${[[830,.13],[610,.18],[390,.24],[180,.32]].map(([lag,alpha])=>`<g class="zamboni-wake-lobe" style="--wake-lag:${lag}ms"><ellipse cx="0" cy="178" rx="22" ry="8" fill="#fff" opacity="${alpha}"/><path d="M-15 178h30" stroke="#e4fbff" stroke-width="1.5" stroke-linecap="round" opacity="${alpha}"/></g>`).join('')}</g><g class="zamboni-drive" data-zamboni-routes="boards diagonal resurfacing"><g class="zamboni-facing"><g class="zamboni-sprite" transform="translate(0 160)" shape-rendering="crispEdges">
    <path d="M-30 24H30v2h8v4H26v2h-52v-2h-12v-4h8Z" fill="#224451" opacity=".15"/>
    <path d="M-38 10h18v14h-18Z" fill="#203746"/>
    <path d="M-36 12h14v6h-14Z" fill="#adc8cf"/><path d="M-36 20h14v2h-14Z" fill="#577888"/>
    <path d="M-28-14h4v-4H6v4h6v8h18v4h4v22h-62Z" fill="#203746"/>
    <path d="M-26-12h4v-4H4v4h6v8h20v6h2v14h-58Z" fill="${paint}"/>
    <path d="M-22-14H4v4h-26Z" fill="#fff1d2"/><path d="M-24-8H8v4h-32Z" fill="#ffffff" opacity=".3"/>
    <path d="M-26 8H30v4h-56Z" fill="#f3eee0"/><path d="M-26 14H32v4h-58Z" fill="#203746" opacity=".35"/>
    <path d="M-20-2h18v2h-18Zm0 4h18v2h-18Z" fill="#203746" opacity=".6"/>
    <path d="M8-28h4v-4h10v4h4v10h-4v4H12v-4H8Z" fill="#203746"/>
    <path d="M12-26h10v8H12Z" fill="#eab88c"/><path d="M20-24h4v4h-4Z" fill="#eab88c"/>
    <path d="M10-30h12v4H8v-2h2Z" fill="#f3eee0"/><path d="M12-34h8v4h-8Z" fill="#f3eee0"/>
    <path d="M10-16h10v4h6v4H16v4H8v-10h2Z" fill="#365d79"/>
    <path d="M20-12h8v4h-8Z" fill="#eab88c"/><path d="M28-16h4v12h-4Z" fill="#203746"/>
    <path d="M4-12h4v8H4Z" fill="#203746"/>
    <path d="M-18-36h6v4h-6Z" fill="#f8bd4b"/><path d="M-20-32h10v2h-10Z" fill="#203746"/>
    <path d="M-16-30h2v14h-2Z" fill="#577888"/>
    <path d="M28 0h4v4h-4Z" fill="#fff1d2"/><path d="M32 12h4v6h-4Z" fill="#adc8cf"/>
    <path d="M-22 14h12v2h2v10h-2v2h-12v-2h-2V16h2Zm38 0h12v2h2v10h-2v2H16v-2h-2V16h2Z" fill="#162b3a"/>
    <path d="M-20 18h8v6h-8Zm38 0h8v6h-8Z" fill="#577888"/>
    <path d="M-18 18h4v4h-4Zm38 0h4v4h-4Z" fill="#d8e8e8"/>
  </g></g></g>`;
}

// Original arena crew pixel artwork, decorative only: never a player or puck.
// A self-contained 56-unit canvas preserves the latest-play artwork footprint.
export function renderRetroIceSweeper(){
  return `<span class="latest-ice-sweeper" aria-hidden="true"><svg viewBox="0 0 56 56" width="112" height="112" focusable="false" shape-rendering="crispEdges">
    <path d="M8 45h38v2h6v4H6v-4h2Z" fill="#b8dce0" opacity=".13"/>
    <path d="M9 49h12v1H9Zm29 2h10v1H38Z" fill="#b8dce0" opacity=".4"/>
    <path d="M19 32h14v6h-3v8h-7v-2h2v-8h-2v7h-7v-3h3Z" fill="#112c3c"/>
    <path d="M21 34h4v5h-4Zm7 0h3v9h-3Z" fill="#436277"/>
    <path d="M16 41h7v3h3v3H15v-2h1Zm10 3h5v2h4v3H25v-3h1Z" fill="#0b202c"/>
    <path d="M15 47h11v1H15Zm10 2h10v1H25Z" fill="#aac5ce"/>
    <g class="ice-sweeper-upper">
      <path d="M21 17h9v3h3v13H18V23h3Z" fill="#102b3c"/>
      <path d="M22 19h6v2h3v10H20v-7h2Z" fill="#d85845"/>
      <path d="M20 28h11v3H20Z" fill="#f4e5bf"/>
      <path d="M22 20h3v7h-3Z" fill="#f08058"/>
      <path d="M23 8h8v3h2v7h-3v3h-7v-4h-2v-6h2Z" fill="#142d3b"/>
      <path d="M24 11h6v3h2v2h-3v3h-5Z" fill="#e6b28b"/>
      <path d="M24 16h3v3h-3Z" fill="#be805e"/>
      <path d="M28 12h2v2h-2Z" fill="#102b3c"/>
      <path d="M22 7h8v2h2v3H20V9h2Z" fill="#e7e7cc"/>
      <path d="M22 7h8v2h-8Z" fill="#faf6dd"/>
      <path d="M20 11h13v2H20Z" fill="#315267"/>
      <g class="ice-sweeper-sweep">
        <path d="M30 23h2v4h2v4h2v4h2v4h2v4h-2v-3h-2v-4h-2v-4h-2v-4h-2Z" fill="#9d7549"/>
        <path d="M30 23h1v4h2v4h2v4h2v4h2v3h-1v-3h-2v-4h-2v-4h-2v-4h-1Z" fill="#e4bb7b"/>
        <path d="M32 41h12v2h3v6H31v-5h1Z" fill="#152f3a"/>
        <path d="M33 42h10v2h3v2H32v-2h1Z" fill="#d85845"/>
        <path d="M32 46h14v3H32Z" fill="#d8ba79"/>
        <path d="M34 46h1v3h-1Zm4 0h1v3h-1Zm4 0h1v3h-1Z" fill="#937043"/>
        <path d="M25 22h4v3h4v3h-7v-2h-3Z" fill="#102b3c"/>
        <path d="M25 23h3v3h3v1h-5Z" fill="#f08058"/>
        <path d="M31 25h3v3h-3Z" fill="#e6b28b"/>
        <path d="M20 24h3v5h6v3h-8v-2h-1Z" fill="#102b3c"/>
        <path d="M21 24h2v5h4v2h-6Z" fill="#d85845"/>
        <path d="M27 29h4v3h-4Z" fill="#e6b28b"/>
      </g>
    </g>
    <g class="ice-sweeper-shavings" fill="#d6f1ed"><path d="M46 48h3v1h-3Zm-4 3h2v1h-2Zm7-6h2v1h-2Z"/></g>
  </svg></span>`;
}

// Decorative postgame identity, separate from in-progress arena breaks.
export function postgameSkaterKey(game){
  return game?.id&&game.league==='NHL'&&game.status==='final'?`${game.id}:NHL:postgame`:null;
}
// Original code-native 16-bit-era hockey art. No licensed sprite or player likeness.
export function renderRetroHockeySkater(game){
  const key=postgameSkaterKey(game);
  if(!key)return '';
  const safeKey=key.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const winner=verifiedTeamFinal(game);
  const safe=v=>typeof v==='string'&&/^#?[0-9a-f]{6}$/i.test(v)?'#'+v.replace('#',''):undefined;
  return `<span class="latest-hockey-skater" data-postgame-skater="${safeKey}" aria-hidden="true"><svg viewBox="0 0 108 108" width="108" height="108" focusable="false" shape-rendering="crispEdges">${renderHockeyBannerSkater(safe(winner?.color),safe(winner?.alternateColor))}</svg></span>`;
}
