// Called with the existing football sprite renderer. Never shows a tracking pin or
// represents the recorded path. Keep the live field/player stats independently rendered.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ball='<path fill="#b66e39" stroke="#fff0ca" stroke-width="1.4" d="M-8-2h3v-2H5v2h3v4H5v2H-5V2h-3Z"/><path d="M-4 0h8m-6-2v4m4-4v4" stroke="#fff0ca" stroke-width="1"/>';
function renderExtraPoint(plan,art){
 const dir=plan.direction===1?1:-1,x=dir===1?660:140,good=plan.outcome==='good',blocked=plan.outcome==='blocked';
 if(!good&&!blocked&&plan.outcome!=='failed')return '';
 const label=good?'Extra point good':blocked?'Extra point blocked':'Extra point missed';
 return `<g class="football-score-beat football-extra-beat" data-football-score-beat="${esc(plan.key)}" data-football-score-kind="extra-point" data-football-score-outcome="${plan.outcome}" style="--fb-score-ms:1500ms" aria-label="${label}"><g transform="translate(${x} 138) scale(${dir} 1)">
  <g transform="translate(-64 0)">${art(plan.colour,'extra-point')}</g>
  <g transform="translate(-42 -4)"><g class="fb-pat-ball">${ball}</g></g>
  ${blocked?`<g transform="translate(-5 13) scale(-.82 .82)">${art(plan.otherColour,'celebrate')}</g>`:''}
  <path d="M61 9v-18M46-9h30M46-9v-31M76-9v-31" stroke="#ffe88e" stroke-width="3" fill="none"/>
  </g><text x="${x-dir*45}" y="185" text-anchor="middle" fill="#fff0cf" stroke="#172e24" stroke-width="3" paint-order="stroke" font-size="13" font-weight="700">${label.toUpperCase()}</text></g>`;
}
const renderEndZonePlayer=(plan,art,pass=false)=>`<g class="fb-td-party" transform="translate(32 ${pass?112:114})"><path fill="#132b21" opacity=".36" d="M-13 12h27v3h-27Z"/><g class="fb-td-cheer" transform="scale(.83)">${art(plan.colour,'celebrate')}</g><path class="fb-td-sparks" fill="#ffe59d" d="M-21-34h4v4h-4zM17-37h4v4h-4zM-15-48h4v4h-4zM10-50h4v4h-4z"/></g>`;
export function renderFootballScoreBeat(plan,art){
 if(!plan||typeof art!=='function')return '';
 if(plan.kind==='extra-point')return renderExtraPoint(plan,art);
 if(plan.kind==='touchdown-hold'){
  const d=plan.direction===1?1:-1,x=d===1?700:100;
  return `<g class="football-score-beat football-td-hold" data-football-score-beat="${esc(plan.key)}" aria-label="End-zone celebration"><g transform="translate(${x} 0) scale(${d} 1)">${renderEndZonePlayer(plan,art)}</g></g>`;
 }
 const td=plan.kind==='touchdown-lead',valid=td||plan.kind==='two-point';
 if(!valid||!(td?['pass','rush','return','finish']:['pass','rush']).includes(plan.method)||!td&&!['good','failed'].includes(plan.outcome))return '';
 const success=td||plan.outcome==='good',pass=plan.method==='pass';
 const x=plan.direction===1?700:100,d=plan.direction===1?1:-1;
 // Place the start/finish on opposite sides of the goal line symbolically,
 // never claim an actual route, try spot, defense, or specific tackle.
 const returning=td&&plan.method==='return';
 const returnStart=plan.returnKind==='interception'?'interception':plan.returnKind==='fumble'?'fumble':'catch';
 const actors=plan.method==='finish'?'':returning
 ?`<g transform="translate(-32 114)"><g class="fb-score-runner"><g class="fb-return-gather">${art(plan.colour,returnStart)}</g><g class="fb-return-run">${art(plan.colour,'run')}</g></g></g>`
 :pass
 ?`<g class="fb-score-passer" transform="translate(-123 115)">${art(plan.colour,'pass')}</g><g transform="translate(${success?-22:-35} 112)"><g class="fb-score-runner">${success?`<g class="fb-score-receiver-await"><g transform="scale(-1 1)">${art(plan.colour,'catch-ready')}</g></g><g class="fb-score-receiver-hold">${art(plan.colour,'run')}</g>`:`<g transform="scale(-1 1)">${art(plan.colour,'catch-ready')}</g>`}</g></g><g transform="translate(-102 95)"><g class="fb-score-ball">${ball}</g></g>`
 :`<g transform="translate(-29 114)"><g class="fb-score-runner">${art(plan.colour,'run')}</g></g>`;
 const dance=td?renderEndZonePlayer(plan,art,pass):'';
 const cue='<path class="fb-score-glow" stroke-width="4" stroke="#fbe6a3" fill="none" d="M0 65v144M7 74l9-6m-8 35 10-4m-12 27 12 3m-10 37 10 8m-12 19 10 12"/>';
 const caption=td?returning?'Illustrative return touchdown finish':'Illustrative touchdown finish':success?'Two-point try good · illustrative finish':'Two-point try failed · illustrative finish';
 const duration=Math.round(Math.max(1,Math.min(td?2800:2000,Number(plan.duration)||1)));
 const label=td?'':`<text class="fb-score-caption" x="${x-d*93}" y="186" text-anchor="middle" fill="#fff0cf" stroke="#172e24" stroke-width="3" paint-order="stroke" font-size="13" font-weight="700">${success?'TWO-POINT TRY GOOD':'TWO-POINT TRY FAILED'}</text>`;
 return `<g class="football-score-beat" data-football-score-beat="${esc(plan.key)}" data-football-score-kind="${td?'touchdown':'try'}" data-football-score-method="${plan.method}" data-football-return-kind="${returning?esc(plan.returnKind):''}" data-football-score-outcome="${success?'good':'failed'}" data-football-location="schematic" style="--fb-score-ms:${duration}ms" aria-label="${esc(caption)}"><g transform="translate(${x} 0) scale(${d} 1)">${success?cue:''}${actors}${dance}</g>${label}</g>`;
}
