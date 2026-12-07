// The illustration's net/crease geometry, in the existing source-oriented SVG.
// Net ownership must come from a separately verified exact-play orientation
// record. ESPN's sampled feeds do not supply one; there is no production emitter
// yet. Do not derive ownership from shot x, home/away, array order or period parity.
export const RINK_NETS=Object.freeze({left:Object.freeze({goalX:128,backX:111,top:118,bottom:166,poseX:144,poseY:149,facing:1}),right:Object.freeze({goalX:672,backX:689,top:118,bottom:166,poseX:656,poseY:149,facing:-1})});
export function renderRinkNets(){const l=RINK_NETS.left,r=RINK_NETS.right;return `<path d="M${l.goalX} ${l.top}h${l.backX-l.goalX}v${l.bottom-l.top}h${l.goalX-l.backX}m${r.goalX-l.goalX}-${r.bottom-r.top}h${r.backX-r.goalX}v${r.bottom-r.top}h${r.goalX-r.backX}" fill="none" stroke="#bc4759" stroke-width="4"/>`;}
// NHL regulation faceoff spots in rink feet, paired with this illustration's
// SVG centers. The schematic blue lines/end circles are not a scale drawing.
const dot=(id,zone,feetX,feetY,x,y)=>Object.freeze({id,zone,feetX,feetY,x,y});
export const RINK_FACEOFF_DOTS=Object.freeze([
 dot('center','center',0,0,400,142),
 dot('neutral-left-upper','neutral',-20,22,288,88),
 dot('neutral-left-lower','neutral',-20,-22,288,196),
 dot('neutral-right-upper','neutral',20,22,512,88),
 dot('neutral-right-lower','neutral',20,-22,512,196),
 dot('end-left-upper','end',-69,22,192,88),
 dot('end-left-lower','end',-69,-22,192,196),
 dot('end-right-upper','end',69,22,608,88),
 dot('end-right-lower','end',69,-22,608,196)
]);
export function renderRinkFaceoffDots(){
 return RINK_FACEOFF_DOTS.map(d=>{
  const ring=d.zone==='center'?48:d.zone==='end'?33:0, color=d.zone==='center'?'#c95b61':'#bd646c';
  return (ring?`<circle cx="${d.x}" cy="${d.y}" r="${ring}" fill="none" stroke="${d.zone==='center'?'#4c7ca5':color}" stroke-width="2"/>`:'')+
   `<circle data-rink-faceoff-dot="${d.id}" cx="${d.x}" cy="${d.y}" r="${d.zone==='center'?5:3}" fill="${color}"/>`;
 }).join('');
}
export function rinkFaceoffDot(event,play){
 const time=String(play?.time||''), text=String(play?.text||'');
 const center=/\b(?:center|centre) (?:ice|dot)\b/i.test(text)||
  /^(?:(?:P[1-3]|1st|2nd|3rd)\s*·\s*20:00|(?:P4|OT|Overtime|4th)\s*·\s*(?:20:00|5:00))(?:\.0+)?$/i.test(time);
 if(center)return {...RINK_FACEOFF_DOTS[0],estimated:false};
 if(event&&Number.isFinite(event.x)&&Number.isFinite(event.y)&&Math.abs(event.x)<=80&&Math.abs(event.y)<=30){
  const rank=RINK_FACEOFF_DOTS.map(d=>({d,dist:Math.hypot(event.x-d.feetX,event.y-d.feetY)})).sort((a,b)=>a.dist-b.dist);
  return {...rank[0].d,estimated:false};
 }
 // Fixed neutral fallback, independent of team order, winner, clock ticks or refresh.
 return {...RINK_FACEOFF_DOTS[1],estimated:true};
}
export function normalizeShotContext(raw,game,exact,event){
 if(!exact||game.league!=='NHL'||!['Shot','Shot on Goal'].includes(raw.type?.text)||raw.scoringPlay||raw.isTurnover||raw.isPenalty||raw.noPlay||raw.retracted||raw.cancelled||raw.overturned||/\b(no[ -]play|nullified|overturned|reversed|penalt(?:y|ies))\b/i.test(raw.text||''))return null;
 const shootingTeamId=String(raw.team?.id||''),other=(game.teams||[]).filter(t=>String(t.id)!==shootingTeamId);if(other.length!==1||!game.teams.some(t=>String(t.id)===shootingTeamId))return null;
 return {source:'ESPN',gameId:game.id,eventId:game.eventId,competitionId:game.competitionId,startsAt:game.startsAt,teamIds:game.teams.map(t=>String(t.id)).sort(),playId:String(raw.id),shootingTeamId,defendingTeamId:String(other[0].id),period:Number.isInteger(raw.period?.number)?raw.period.number:null,point:event?{x:event.x,y:event.y}:null};
}
export function verifiedShotNet(game,play){
 const c=play?.shotContext,e=c?.defendingEnd,period=Number(/^P([1-9]\d*)$/.exec(game.period||'')?.[1]);
 if(c?.source!=='ESPN'||!['Shot','Shot on Goal'].includes(play.type)||!e||e.verified!==true||e.coordinateFrame!=='source-rink'||typeof e.end!=='string'||!Object.hasOwn(RINK_NETS,e.end)||!Number.isInteger(period)||c.period!==period||e.period!==period)return null;
 const ids=(game.teams||[]).map(t=>String(t.id)).sort();if(ids.length!==2||new Set(ids).size!==2||!ids.includes(c.defendingTeamId)||c.defendingTeamId===c.shootingTeamId||c.shootingTeamId!==play.teamId||JSON.stringify(c.point)!==JSON.stringify(play.event?{x:play.event.x,y:play.event.y}:null))return null;
 for(const a of[c,e])if(a.gameId!==game.id||a.eventId!==game.eventId||a.competitionId!==game.competitionId||a.startsAt!==game.startsAt||a.playId!==String(play.id)||JSON.stringify(a.teamIds)!==JSON.stringify(ids))return null;
 if(e.teamId!==c.defendingTeamId)return null;return {end:e.end,teamId:c.defendingTeamId,...RINK_NETS[e.end]};
}
export function verifiedGoalieCrease(game,play,outcome){
 const e=outcome?.defendingEnd,period=Number(/^P([1-9]\d*)$/.exec(game.period||'')?.[1]);
 if(outcome?.kind!=='save'||!e||e.verified!==true||e.coordinateFrame!=='source-rink'||typeof e.end!=='string'||!Object.hasOwn(RINK_NETS,e.end)||!Number.isInteger(period)||period!==outcome.period||e.period!==period)return null;
 if(e.gameId!==game.id||e.eventId!==game.eventId||e.competitionId!==game.competitionId||e.startsAt!==game.startsAt||e.playId!==String(play.id)||e.teamId!==outcome.teamId||e.goalieId!==outcome.actorId||JSON.stringify(e.teamIds)!==JSON.stringify((game.teams||[]).map(t=>String(t.id)).sort()))return null;
 const net=verifiedShotNet(game,play);if(!net||net.end!==e.end||net.teamId!==outcome.teamId)return null;
 return {end:e.end,...RINK_NETS[e.end]};
}
