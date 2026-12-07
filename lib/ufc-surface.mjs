import {safeHeadshot} from './images.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const regions=['head','body','leg'];
const count=value=>Number.isInteger(value)&&value>=0?String(value):'—';
const silhouette=`<svg class="ufc-silhouette" viewBox="0 0 240 400" aria-hidden="true"><circle cx="120" cy="42" r="27"/><path d="M91 77Q120 67 149 77L165 162 149 219 157 299 174 385 143 389 119 282 99 389 67 385 83 299 91 219 75 162Z"/><path d="M94 80L69 87 45 153 29 208 49 216 73 164 99 116M146 80L171 87 195 153 211 208 191 216 167 164 141 116"/></svg>`;
function figure(team,index,highlights){
  const src=safeHeadshot(team?.stanceImage),id=String(team?.id||'');
  const pulses=regions.map(region=>{
    const delta=highlights.filter(h=>String(h.fighterId)===id&&h.region===region&&Number.isInteger(h.delta)&&h.delta>0).reduce((n,h)=>n+h.delta,0);
    return delta?`<span class="ufc-hit-region ufc-hit-${region}" data-strike-region="${region}" aria-label="${esc(team?.name)}: ${delta} additional significant ${region} strikes received"><span>+${delta}</span></span>`:'';
  }).join('');
  return `<figure class="ufc-fighter ufc-fighter-${index}" data-fighter-id="${esc(id)}"><div class="ufc-figure ${src?'has-stance':''}">${silhouette}${src?`<img class="ufc-stance" src="${esc(src)}" alt="${esc(team?.name)}" referrerpolicy="no-referrer" decoding="async">`:''}${pulses}<span class="ufc-stance-fallback">Portrait unavailable</span></div><figcaption>${esc(team?.name||'Fighter')}</figcaption></figure>`;
}
function renderLegacyUfcSurface(game,{strikeHighlights=[]}={}){
  const teams=(game.teams||[]).slice(0,2),received=game.ufcStrikeRegions||[];
  const highlights=game.status==='inprogress'&&!game.statsStale&&!game.scoreboardStale?strikeHighlights:[];
  const rows=regions.map(region=>`<div class="ufc-region-row"><b>${count(received.find(r=>String(r.fighterId)===String(teams[0]?.id))?.[region])}</b><span>${region==='leg'?'Legs':region[0].toUpperCase()+region.slice(1)}</span><b>${count(received.find(r=>String(r.fighterId)===String(teams[1]?.id))?.[region])}</b></div>`).join('');
  return `<div class="ufc-strike-surface" data-ui><div class="ufc-fighter-grid">${figure(teams[0],0,highlights)}<div class="ufc-strike-totals"><h4>Strikes received</h4><p>Significant · bout totals</p>${rows}<small>${game.sample?'Fictional demo totals':game.statsStale||game.scoreboardStale?'Stale source totals':game.status==='final'?'Final reported totals':'ESPN reported totals'}</small></div>${figure(teams[1],1,highlights)}</div><p class="ufc-strike-note">Highlights show increases in reported totals, not individual hits. Body regions are approximate.</p></div>`;
}

// One fixed scale across both corners and every round. These are cumulative
// received counts; corrections replace prior values, never accumulate deltas.
export const UFC_HEAT_MAX=100;
export function ufcHeatOpacity(value){return Number.isSafeInteger(value)&&value>0?.18+.4*Math.sqrt(Math.min(value/UFC_HEAT_MAX,1)):0;}
export function ufcHeatRedMix(value){return Number.isSafeInteger(value)&&value>0?Math.min(value/UFC_HEAT_MAX,1):0;}
function liveFigure(team,index,received){
 const src=safeHeadshot(team?.stanceImage),id=String(team?.id||'');
 const heat=regions.map(region=>`<span class="ufc-heat-region" data-ufc-heat="${region}" style="opacity:${ufcHeatOpacity(received?.[region])}" aria-label="${esc(team?.name)}: ${count(received?.[region])} significant ${region} strikes received"><img class="ufc-heat-layer" alt="" data-region="${region}" data-ufc-heat-tone="amber"><img class="ufc-heat-layer" alt="" data-region="${region}" data-ufc-heat-tone="red" style="opacity:${ufcHeatRedMix(received?.[region])}"></span>`).join('');
 const taken=regions.map((region,i)=>`<span>${['H','B','L'][i]} <b data-ufc-count="taken-${index}-${region}">${count(received?.[region])}</b></span>`).join(' · ');
 return `<figure class="ufc-fighter ufc-fighter-${index}" data-fighter-id="${esc(id)}"><div class="ufc-figure ${src?'has-stance':''}">${silhouette}${src?`<img class="ufc-stance" src="${esc(src)}" alt="${esc(team?.name)}" referrerpolicy="no-referrer" decoding="async">`:''}<span class="ufc-portrait-heat" aria-hidden="true">${heat}</span></div><figcaption>${esc(team?.name||'Fighter')}<small class="ufc-taken-caption" title="Significant strikes taken: head, body, legs">Sig. taken · ${taken}</small></figcaption></figure>`;
}
export function renderUfcSurface(game,options={}){
 if(game.status!=='inprogress')return renderLegacyUfcSurface(game,options);
 const teams=(game.teams||[]).slice(0,2),safe=!(game.statsStale||game.scoreboardStale)&&teams.length===2&&new Set(teams.map(t=>String(t.id))).size===2,received=teams.map(t=>{const rows=(game.ufcStrikeRegions||[]).filter(row=>String(row.fighterId)===String(t.id));return safe&&rows.length===1?rows[0]:null;});
 // Provider normalization stores received target totals on the recipient.
 // The opponent's received row is this fighter's own verified landed split.
 const landed=[received[1],received[0]];
 const rows=regions.map(region=>`<div class="ufc-region-row"><b data-ufc-count="0-${region}">${count(landed[0]?.[region])}</b><span>${region==='leg'?'Legs':region[0].toUpperCase()+region.slice(1)}</span><b data-ufc-count="1-${region}">${count(landed[1]?.[region])}</b></div>`).join('');
 return `<div class="ufc-strike-surface ufc-live-surface" data-ui data-bout-id="${esc(game.id)}"><div class="ufc-fighter-grid">${liveFigure(teams[0],0,received[0])}<div class="ufc-strike-totals"><h4>Strikes Landed</h4><p>Significant by target</p>${rows}</div>${liveFigure(teams[1],1,received[1])}</div></div>`;
}
