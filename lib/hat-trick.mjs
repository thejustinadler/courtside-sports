import {isShootoutSource} from "./hockey-attempt-evidence.mjs";
import {teamFinalIdentity,teamFinalPalette} from './team-final.mjs';
const list=v=>Array.isArray(v)?v:[],id=v=>typeof v==='string'||typeof v==='number'?String(v):null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const integer=v=>(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))&&Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null;
// Same-summary, same-occurrence proof only. A skater's keyed GAME goals must
// corroborate three distinct credited regulation/OT plays. Never use season
// totals, prose, the team score, or shootout attempts as individual goal counts.
export function normalizeNhlGoalLedger(raw,game,context){
 if(game?.league!=='NHL'||!context||!teamFinalIdentity(game))return null;
 const totals=new Map(),bad=new Set(),teams=new Set(game.teams.map(t=>t.id));
 for(const group of list(raw.boxscore?.players))for(const category of list(group.statistics)){
  const indexes=list(category.keys).flatMap((k,i)=>k==='goals'?[i]:[]);if(indexes.length!==1)continue;
  for(const row of list(category.athletes)){
   const athlete=id(row.athlete?.id),team=id(group.team?.id),goals=integer(row.stats?.[indexes[0]]);if(!athlete||!teams.has(team)||goals===null)continue;
   const before=totals.get(athlete);if(before&&(before.teamId!==team||before.goals!==goals))bad.add(athlete);
   totals.set(athlete,{teamId:team,goals});
  }
 }
 const summary=new Map(list(raw.scoringPlays).filter(p=>id(p?.id)).map(p=>[id(p.id),p])),unique=new Map();
 for(const p of list(raw.plays))if(id(p?.id))unique.set(id(p.id),p); // last correction wins
 const goals=[];
 for(const [playId,p]of unique){
  const s=summary.get(playId),type=p.type?.text||'',period=p.period?.number;
  if(isShootoutSource(p,game)||isShootoutSource(s||{},game)||!/^goal$/i.test(type)||p.scoringPlay===false||!(p.scoringPlay===true||s)||/shootout|overturned|no goal|disallowed|rescinded|reversed/i.test([p.text,p.period?.displayValue,p.period?.type].join(' ')))continue;
  if(!Number.isSafeInteger(period)||period<1)continue;
  const people=list(p.participants),scorers=people.filter(x=>/^(scorer|goal-scorer)$/.test(x.type||''));if(scorers.length!==1)continue;
  const scorerId=id(scorers[0].athlete?.id),stat=totals.get(scorerId);if(!stat||bad.has(scorerId))continue;
  const owners=[id(p.team?.id),id(s?.team?.id),id(scorers[0].athlete?.team?.id),stat.teamId].filter(Boolean);
  if(new Set(owners).size!==1||!teams.has(owners[0])||people.some(x=>id(x.athlete?.id)===scorerId&&/^(assist|assister)$/.test(x.type||'')))continue;
  const team=game.teams.find(t=>t.id===stat.teamId),field=team.homeAway==='home'?'homeScore':team.homeAway==='away'?'awayScore':null;
  const scoreAfter=field?integer(p[field]??s?.[field]):null;if(scoreAfter===null||scoreAfter<1||scoreAfter>team.score)continue;
  goals.push({playId,scorerId,teamId:stat.teamId,scoreAfter});
 }
 return {identity:teamFinalIdentity(game),players:[...totals].filter(([p])=>!bad.has(p)).map(([scorerId,s])=>({scorerId,...s,credits:goals.filter(g=>g.scorerId===scorerId)}))};
}
export function hatTrickKey(game,scorerId){const identity=teamFinalIdentity(game);return identity&&scorerId?JSON.stringify([identity,scorerId]):null;}
export function verifiedHatTrick(event,game){
 if(event?.kind!=='goal'||game?.league!=='NHL'||!['inprogress','final'].includes(game.status)||game.statsStale||game.scoreboardStale||game.displayFrozen)return null;
 const p=event.play,ledger=game.liveDetails?.nhlGoalLedger;
 if(!p?.scorerId||p.hockeyAttempt?.kind==='shootout'||/^shootout/i.test(p.type||'')||ledger?.identity!==teamFinalIdentity(game))return null;
 const row=ledger.players?.find(x=>x.scorerId===p.scorerId&&x.teamId===event.teamId),credits=row?.credits;
 if(row?.goals!==3||credits?.length!==3||new Set(credits.map(g=>g.playId)).size!==3||new Set(credits.map(g=>g.scoreAfter)).size!==3)return null;
 const current=credits.find(g=>g.playId===p.id);if(!current||current.scoreAfter!==p.scoreAfter||current.scoreAfter!==Math.max(...credits.map(g=>g.scoreAfter)))return null;
 const person=p.participants?.filter(x=>x.id===p.scorerId&&/^(scorer|goal-scorer)$/.test(x.role)&&x.teamId===event.teamId);
 if(person?.length!==1)return null;
 return {key:hatTrickKey(game,p.scorerId),scorerId:p.scorerId,teamId:event.teamId,playId:p.id,goalIds:credits.map(g=>g.playId).sort()};
}
export const HAT_TRICK_DURATION_MS=4800;
// Original pixel caps, thrown from both spectator sides onto the existing rink.
export function renderHatTrick(event,game){
 const proof=verifiedHatTrick(event,game);if(!proof||event.hatTrick?.key!==proof.key)return '';
 const palette=teamFinalPalette(game.teams.find(t=>t.id===event.teamId));
 return `<g class="surface-hat-trick" data-hat-trick="${esc(proof.key)}" aria-hidden="true" clip-path="url(#rink-bounds)" shape-rendering="crispEdges" style="--hat-primary:${palette.primary};--hat-accent:${palette.accent}">${Array.from({length:28},(_,i)=>{
 const noise=n=>{const v=Math.sin(n*12.9898)*43758.5453;return v-Math.floor(v);};
 const x=130+Math.round(noise(i+1)*535),y=65+Math.round(noise(i+101)*155),dx=i%2?-120:120,dy=i%3?-130:150;
 return `<g transform="translate(${x} ${y})"><ellipse class="hat-shadow" cx="0" cy="6" rx="11" ry="3" fill="#26495b" opacity=".24"/><g class="pixel-hat-flight" style="--hat-x:${dx}px;--hat-y:${dy}px;--hat-spin:${i%2?-290:290}deg;--hat-delay:${i*65}ms"><g transform="rotate(${i*37%70-35})"><path fill="#162338" d="M-9-7H5V-4H8V1H15V5H-11V1H-9Z"/><path fill="${i%4===0?'#f1ecd9':'var(--hat-primary)'}" d="M-7-5H3V-3H6V1H-9V-2H-7Z"/><path fill="var(--hat-accent)" d="M-9 1H12V3H-9Z"/><path fill="#fff" opacity=".65" d="M-6-4H-2V-2H-6Z"/></g></g></g>`;
 }).join('')}</g>`;
}
