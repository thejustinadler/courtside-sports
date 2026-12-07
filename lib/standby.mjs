import {isBasketball,renderBasketballCourt} from './basketball.mjs';
import {scoreboardIsStale} from './display-data.mjs';
import {formatStart} from './schedule.mjs';
import {controllerGameList,controllerPickId} from './controller-games.mjs';
import {renderSurface} from './live-view.mjs';
import {renderRetroZamboni} from './surface-breaks.mjs';

const leagues=['NFL','NHL','NCAAF','UFC','NBA','NCAAB'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validIdentity=g=>Array.isArray(g.teams)&&g.teams.length===2&&g.teams.every(t=>typeof t?.name==='string'&&t.name.trim());
const when=g=>Number.isFinite(Date.parse(g.startsAt))?Date.parse(g.startsAt):Infinity;
export const STANDBY_ARENA_DWELL_MS=30*60*1000;
export function standbyArenaTheme(mode,now=Date.now(),league='NHL'){
 if(mode==='hockey')return 'ice';
 if(mode==='football')return 'field';
 // A shared half-hour phase keeps TVs and refreshed sessions aligned.
 if(mode==='rotate')return Math.floor(now/STANDBY_ARENA_DWELL_MS)%2===0?'ice':'field';
 if(mode==='basketball'||isBasketball(league))return 'court';
 return league==='NHL'?'ice':league==='UFC'?'octagon':'field';
}
export const STANDBY_DWELL_MS=10000;
export function standbySpotlight(feed={},config={},now=Date.now(),{failed=false,rotation,paused=false}={}){
 const enabled=new Set((config.leagues??leagues).filter(x=>leagues.includes(x)));
 const complete=feed.status==='snapshot'||(feed.status==='sample'&&feed.provider==='sample');
 const trusted=!failed&&!feed.stale&&(complete||feed.status==='partial');
 // Use the same slate and card-pick semantics as the remote. Exclude retained
 // pins, finished games and unverified statuses from the on-screen invitation.
 const rows=trusted?controllerGameList(feed.games??[],config,[],now,{feed,enabledLeagues:[...enabled]}).games:[];
 const available=rows.filter(g=>g?.id&&enabled.has(g.league)&&validIdentity(g)&&!g.displayFrozen&&!scoreboardIsStale(g,feed,now));
 const byTime=(a,b)=>when(a)-when(b)||String(a.id).localeCompare(String(b.id));
 const live=available.filter(g=>g.status==='inprogress'&&!g.awaitingUfcResult).sort(byTime);
 const upcoming=available.filter(g=>g.status==='scheduled'&&(when(g)>now||g.timeTbd===true||g.timeValid===false)).sort(byTime);
 const picks=new Map();
 for(const g of [...live,...upcoming]){const key=controllerPickId(g);if(!picks.has(key))picks.set(key,g);}
 const list=[...picks.values()];
 const index=rotation?.sync([...picks.keys()],now,{paused})??0;
 const game=list[index]??null;
 const theme=standbyArenaTheme(config.standbyArenaMode,now,game?.league??(enabled.has('NHL')?'NHL':[...enabled][0]));
 return {game,theme,index,count:list.length,label:game?(game.status==='inprogress'?'On now':'Up next'):null,empty:trusted&&complete&&!scoreboardIsStale(null,feed,now)?'No games available to select right now':'Waiting for schedule updates'};
}

export class StandbyRotation{
 reset(){this.key=null;this.until=0;}
 sync(keys,now,{paused=false}={}){
  if(!keys.length){this.reset();return 0;}
  let index=keys.indexOf(this.key);
  if(index<0){index=0;this.until=now+STANDBY_DWELL_MS;}
  else if(paused){this.until=now+STANDBY_DWELL_MS;}
  else if(now>=this.until){index=(index+1)%keys.length;this.until=now+STANDBY_DWELL_MS;}
  this.key=keys[index];
  return index;
 }
}

export function standbyHeader(info,config,{teamMark,leagueMark,broadcastBadges,tvProfile}){
 const {game,label,empty,index,count}=info;
 if(!game)return `<div class="standby-header standby-header--empty"><div class="standby-eyebrow">COURTSIDE <span> / </span> STANDBY</div><h1>${esc(empty)}</h1><p>Pick a game from the remote when you’re ready.</p></div>`;
 const fighter=game.league==='UFC';
 const clock=game.status==='scheduled'?formatStart(game,config):'Live coverage';
 const teams=game.teams.map(t=>`<div class="standby-team">${teamMark(t,{large:true,fighter,tvHeader:tvProfile})}<h2>${esc(t.name)}</h2></div>`).join('<span class="standby-versus" aria-hidden="true">VS</span>');
 return `<div class="standby-header"><div class="standby-header-rail"><span class="standby-eyebrow">${leagueMark(game.league)} COURTSIDE <span> / </span> STANDBY</span><span class="status-pill standby-tag">${game.sample?'DEMO · ':''}${esc(label)}</span>${count>1?`<span class="standby-position" aria-label="Matchup ${index+1} of ${count}">${index+1} / ${count}</span>`:''}</div><div class="standby-matchup">${teams}</div><div class="standby-meta"><span>${esc(clock)}</span>${broadcastBadges(game,{compact:true})}<span class="standby-remote">Select on the remote to watch</span></div></div>`;
}

// Keep the live field plane. The crew is original pixel art on the same
// grid as the in-game characters, without uniforms or replay markers.
function crewWorker(vest){
 return `<path d="M-16 13h33v5h-33Z" fill="#183b2a" opacity=".32"/>
 <g class="standby-crew-leg-a"><path d="M-9-4h9V7h-3v8h-11V9h5Z" fill="#142936"/><path d="M-7-2h5v9h-5Z" fill="#598095"/><path d="M-12 11h7v2h-7Z" fill="#e8ddb8"/></g>
 <g class="standby-crew-leg-b"><path d="M1-4h9v11h3v8H2V8H1Z" fill="#142936"/><path d="M3-2h5v9H3Z" fill="#7093a4"/><path d="M5 11h6v2H5Z" fill="#e8ddb8"/></g>
 <path d="M-10-26h21v3h5v14h-6v7H-9v-6h-7v-14h6Z" fill="#142936"/>
 <path d="M-9-24H9v19H-7v-6h-6v-8h4Z" fill="${vest}"/>
 <path d="M-6-23h3v15h-3Zm11 0h3v15H5ZM-7-10H9v3H-7Z" fill="#fff2bd"/>
 <path d="M10-20h5v6h8v6H12v-4h-2Z" fill="#142936"/><path d="M14-13h7v4h-7Z" fill="#deb385"/>
 <path d="M-9-40h18v2h4v11H8v4H-5v-3h-5Z" fill="#142936"/>
 <path d="M-6-34H8v3h3v3H6v3H-5v-4h-1Z" fill="#deb385"/>
 <path d="M-12-35h3v-5h17v3h3v3h6v3H-12Z" fill="#f3e6b6"/><path d="M-7-39H6v2H-7Z" fill="#fff6dd"/>
 <path d="M5-31h3v2H5Z" fill="#142936"/>`;
}
const paintCart=`<g transform="translate(0 1)">
 <path d="M-19 10h39v6h-39Z" fill="#193328" opacity=".34"/>
 <path d="M-17-3h7v18h-7zM10-3h7v18h-7z" fill="#142936"/>
 <path d="M-14-18h28v4h3v19H-17v-18h3Z" fill="#142936"/>
 <path d="M-13-14h26V2h-26Z" fill="#d37429"/><path d="M-11-14h22v5h-22Z" fill="#f6af50"/>
 <path d="M-7-19H7v12H-7Z" fill="#ece5c4"/><path d="M-4-22h8v5h-8Z" fill="#9bafad"/>
 <path d="M-21-12h-15v-3h14v-4h13v3h-10v6h-2Z" fill="#aabfbd"/>
 <path d="M-3 3h6v5h-6Z" fill="#e6dcad"/>
 </g>`;
const field=()=>renderSurface({league:'NFL',teams:[]},{withCallout:false,standbyArt:`<g class="standby-field-crew" aria-hidden="true" shape-rendering="crispEdges">
 <path class="standby-fresh-yardline" d="M340 95v116" pathLength="1" fill="none" stroke="#f3f4db" stroke-width="3"/>
 <g transform="translate(340 87)"><g class="standby-paint-pass"><g transform="translate(-33 0)">${crewWorker('#ef9a38')}</g>${paintCart}</g></g>
 <g transform="translate(519 177)"><g class="standby-turf-worker">${crewWorker('#379ba3')}
 <g class="standby-rake"><path d="M5-23h4v4h4v4h4v4h4v4h4v4h4v4h4v5h-4V2h-4v-4h-4v-4h-4v-4h-4v-4H9v-4H5Z" fill="#e3c18a"/>
 <path d="M22 6h23v4h-3v4h-3v-4h-4v4h-3v-4h-4v4h-3v-4h-3Z" fill="#a9c5c2"/></g>
 </g></g>
 </g>`});
// Move the same game sprite on a quieter standby-only route. Each strip
// grows from the rear roller, not the front of the vehicle.
const ice=()=>renderSurface({league:'NHL',teams:[]},{withCallout:false,standbyArt:`<g class="standby-zamboni" clip-path="url(#rink-bounds)" aria-hidden="true">
 <path class="standby-ice-finish standby-ice-finish-near" d="M181 188h255" pathLength="1"/>
 <path class="standby-ice-finish standby-ice-finish-far" d="M503 122H248" pathLength="1"/>
 <g class="standby-zamboni-pass"><g class="standby-zamboni-facing"><g transform="translate(0 -160)">${renderRetroZamboni('#d88b45')}</g></g></g>
 </g>`});
// Grounded corner drills: the hips follow the path; the two foot tracks
// counter that motion on support and lift only during their swing phase.
function warmupFighter(tape,shorts,skin,highlight){
 const glove=(x,y)=>`<path d="M${x} ${y}h10v3h3v9h-3v3h-10v-3h-3v-9h3Z" fill="#152532"/><path d="M${x} ${y+3}h9v8h-9Z" fill="${tape}"/>`;
 const arms={
  rest:`<path d="M-15-36h-6v8h-3v16h5v-7h4v-8h5v-9ZM11-36h7v8h5v16h-5v-7h-4v-7h-4Z" fill="${skin}"/>${glove(-25,-15)}${glove(16,-15)}`,
  overhead:`<path d="M-15-36h-9v-9h-4v-13h5v-8h8v-6h7v7h-7v6h-6v10h5v7h8ZM10-36h9v-8h5v-14h-5v-8h-8v-6H4v7h7v6h6v10h-5v7H5Z" fill="${skin}"/>${glove(-11,-75)}${glove(0,-75)}`,
  hips:`<path d="M-15-36h-8v6h-5v9h5v6h10v-7h-6v-5h7ZM11-36h8v6h5v9h-5v6H9v-7h6v-5h-7Z" fill="${skin}"/>${glove(-17,-22)}${glove(6,-22)}`
 };
 return `<g shape-rendering="crispEdges">
 <ellipse cx="1" cy="16" rx="23" ry="4" fill="#182b37" opacity=".25"/>
 <g class="standby-fighter-leg standby-fighter-leg-back">
 <path d="M3-10h12v14h-1v4h4v4h4v4H7v-5H4V5H3Z" fill="#152532"/>
 <path d="M5-9h8V4h-2v7h5v2h4v2H9v-4H6V4H5Z" fill="${skin}"/>
 <path d="M10 12h8v2h-8Z" fill="${highlight}"/>
 </g>
 <g class="standby-fighter-leg standby-fighter-leg-front">
 <path d="M-11-10H1V4h-3v5h2v3h5v5H-9v-6h-3V3h1Z" fill="#152532"/>
 <path d="M-9-9h8V2h-3v8h2v2h5v3H-7v-4h-3V3h1Z" fill="${skin}"/>
 <path d="M-5 12h6v2h-6Z" fill="${highlight}"/>
 </g>
 <g class="standby-fighter-pose">
 <path d="M-13-19h28v8h4v12H7v-4H2v4h-15v-8h-4v-9h4Z" fill="#152532"/>
 <path d="M-12-17h25v7h3v7H7v-4H0v4h-11v-7h-3Z" fill="${shorts}"/><path d="M-11-16h24v4h-24ZM11-9h3v5h-3Z" fill="${tape}"/>
 <path d="M-13-39h8v-5H9v4h6v21h-5v5h-21v-7h-5v-14h3Z" fill="#152532"/>
 <path d="M-10-38h8v-4H8v4h5v15H8v7h-17v-7h-4v-11h3Z" fill="${skin}"/><path d="M-11-36h9v5h-9ZM5-38h6v9H5Z" fill="${highlight}"/>
 <path d="M-7-55h16v3h4v6h3v9H9v4H-5v-3h-5v-15h3Z" fill="#152532"/>
 <path d="M-7-49H7v4h5v7H7v3H-4v-3h-3Z" fill="${skin}"/><path d="M-8-54h16v4H-5v8h-4Z" fill="#403432"/><path d="M7-44h3v2H7Z" fill="#152532"/>
 ${Object.entries(arms).map(([pose,art])=>`<g class="standby-fighter-arms standby-fighter-${pose}">${art}</g>`).join('')}
 </g></g>`;
}
// Cut equal corner diagonals from a square. The only foreshortening is the
// scene's CSS perspective, so the eight underlying edges are identical.
export function standbyOctagonPoints(radius=205,cx=270,cy=233){
 const corner=radius*(Math.SQRT2-1);
 return [[-corner,-radius],[corner,-radius],[radius,-corner],[radius,corner],[corner,radius],[-corner,radius],[-radius,corner],[-radius,-corner]].map(([x,y])=>[x+cx,y+cy]);
}
const octagonPointList=(r,cy)=>standbyOctagonPoints(r,270,cy).map(pair=>pair.map(n=>n.toFixed(3)).join(',')).join(' ');
const octagon=()=>{
 const points=standbyOctagonPoints();
 const fence=[7,0,1,2].map(i=>points[i]);
 const surface=fence.map(pair=>pair.map(n=>n.toFixed(3)).join(','));
 const rail=[...fence].reverse().map(([x,y])=>`${x.toFixed(3)},${(y-17).toFixed(3)}`);
 return `<svg class="standby-octagon-plane" viewBox="0 0 540 480" role="img" aria-label="Two illustrated fighters face away from each other, stretching and warming up in separate corners of the UFC Octagon. No bout is selected.">
 <defs><linearGradient id="st-mat" x2="0" y2="1"><stop stop-color="#c3cdcb"/><stop offset="1" stop-color="#95acae"/></linearGradient>
 <pattern id="st-cage-mesh" width="8" height="10" patternUnits="userSpaceOnUse"><path d="m0 5 4-5 4 5-4 5Z" fill="none" stroke="#758a8f" stroke-width=".7" opacity=".65"/></pattern></defs>
 <polygon points="${octagonPointList(205,244)}" fill="#243942" stroke="#5d747a" stroke-width="3"/>
 <polygon class="standby-octagon-mat" points="${octagonPointList(205,233)}" fill="url(#st-mat)" stroke="#3f555e" stroke-width="5"/>
 <polygon points="${octagonPointList(190,233)}" fill="none" stroke="#e8eeeb" stroke-width="2" opacity=".65"/>
 <polygon points="${[...surface,...rail].join(' ')}" fill="url(#st-cage-mesh)" stroke="#789096" stroke-width="2"/>
 ${points.map(([x,y],i)=>`<path d="M${x.toFixed(3)} ${y.toFixed(3)}v-${[0,1,2,7].includes(i)?17:8}" stroke="#526973" stroke-width="4"/>`).join('')}
 <path d="M70 205v55" stroke="#963f48" stroke-width="7"/><path d="M470 205v55" stroke="#436e9a" stroke-width="7"/>
 <image class="standby-octagon-logo" href="https://a.espncdn.com/i/teamlogos/leagues/500/ufc.png" x="207" y="170" width="126" height="126" aria-hidden="true"/>
 <g transform="translate(142 304) scale(-1.12 1.12)"><g class="standby-fighter red-corner">${warmupFighter('#d76259','#813e4b','#c88765','#e4a67c')}</g></g>
 <g transform="translate(400 309) scale(1.12)"><g class="standby-fighter blue-corner">${warmupFighter('#568fc3','#315377','#9b603f','#c18258')}</g></g>
 </svg>`;
};
const art={field,ice,octagon};
const titles={field:'Getting the field ready',ice:'Fresh ice',octagon:'Warming up in the Octagon'};
export function standbyArena(theme){
 if(theme==='court')return renderBasketballCourt({league:'NBA',teams:[]},{standby:true});
 const k=Object.hasOwn(art,theme)?theme:'field';
 return `<article class="panel standby-arena standby-arena--${k}"><div class="standby-arena-copy"><div class="standby-eyebrow">GAME CENTER <span> / </span> STANDBY</div><h2>${titles[k]}</h2></div><div class="standby-arena-art">${k==='octagon'?`<div class="standby-octagon-scene">${octagon()}</div>`:art[k]()}</div><div class="standby-arena-foot"><span><i aria-hidden="true"></i> READY WHEN YOU ARE</span><span>NO GAME SELECTED</span></div></article>`;
}
