import {footballCallPlan,renderFootballCallScene} from './football-call-scenes.mjs';
import {renderedHockeyAttempt} from './hockey-attempt-evidence.mjs';
import {renderFootballPlayer} from './football-sprites.mjs';
import {renderHockeySkater,renderHockeyGoalie,renderHockeyReferee,NHL_SURFACE_RETRO_MS,fitHockeyArt} from './hockey-sprites.mjs';
import {surfaceOutcome,surfaceStoppage} from './surface-outcomes.mjs';
import {verifiedGoalieCrease,verifiedShotNet,rinkFaceoffDot,RINK_NETS} from './rink-geometry.mjs';
import {surfaceBreak} from './surface-breaks.mjs';
import {footballKick,renderRetroKick} from './football-retro.mjs';
import {safeTeamColor} from './images.mjs';
import {fitShotShooter,shotFacing,shotIllustration} from './hockey-shot-scene.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const footballKinds=new Map([['rush','run'],['run','run'],['pass reception','pass'],['pass completion','pass'],['completed pass','pass'],['pass incompletion','incomplete'],['incomplete pass','incomplete'],['sack','sack'],['field goal good','field-goal'],['field goal missed','field-goal'],['field goal blocked','field-goal'],['extra point good','extra-point'],['extra point missed','extra-point'],['extra point blocked','extra-point']]);
const hockeyKinds=new Map([['shot','shot'],['shot on goal','shot'],['missed','missed'],['missed shot','missed'],['blocked','blocked'],['blocked shot','blocked'],['hit','check'],['body check','check'],['face off','faceoff'],['faceoff','faceoff']]);
export const SURFACE_RETRO_MS=1000;
export const FOOTBALL_OUTCOME_MS=1900;
const passKind=k=>k==='pass'||k==='incomplete';
const FOOTBALL_TURNOVER_MS=2050;
const footballContact=k=>k==='run'||k==='sack';
const scoringKick=k=>k==='field-goal'||k==='extra-point';
export function surfacePlayContext(g){return g?.id?JSON.stringify([g.league,g.id,g.startsAt||'',(g.teams||[]).map(t=>String(t.id)).sort()]):null;}
const point=(p,g)=>p&&finite(p.x)&&p.x>=0&&p.x<=100&&(g.teams||[]).some(t=>String(t.id)===p.teamId)?p:null;
const FOOTBALL_KICK_STORY_MS=2100;
function footballKickStory(game,p,_type){
 const a=p.kickOutcome;
 if(!a||a.source!=='ESPN'||a.gameId!==game.id||a.playId!==String(p.id)||a.type!==p.type||
    p.noPlay||p.retracted||p.cancelled||p.overturned||p.scoringType||p.scoringPlay||p.isPenalty||p.isTurnover||p.surfaceSketchInvalid||game.teams.length!==2)return null;
 const start=game.teams.find(t=>String(t.id)===a.fromTeamId),end=game.teams.find(t=>String(t.id)===a.toTeamId);
 if(!start||!end||start===end||a.fromTeamId!==p.start?.teamId||a.toTeamId!==p.end?.teamId)return null;
 if(!['punt','kickoff'].includes(a.kind)||!['return','fair-catch','touchback'].includes(a.branch))return null;
 return {kind:a.kind,branch:a.branch,direction:start===game.teams[1]?-1:1,kicker:safeTeamColor(start.color,'#7f9ca9'),receiver:safeTeamColor(end.color,'#7f9ca9')};
}

const FOOTBALL_TIMEOUT_MS=2100;
export function footballTimeoutPlan(game,p){
 if(!p?.id||!['NFL','NCAAF'].includes(game.league)||p.scoringType||p.scoringPlay||p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty||p.isTurnover||p.surfaceSketchInvalid)return null;
 const type=String(p.type?.text??p.type??'').trim(),announcement=String(p.text??'').trim();
 if(!/^(?:(?:Official|Official's|Officials'|Team|TV|Media|Injury) )?Time[ -]?out$/i.test(type)||!/^(?:(?:Official|Official's|Officials'|Team|TV|Media|Injury) )?Time[ -]?out\b/i.test(announcement)||/\b(no[ -]play|nullified|overturned|reversed)\b/i.test(p.text||''))return null;
 // A timeout's owner field can be the team with possession. Only a caller
 // explicitly named by a team-timeout announcement may get the team badge.
 const caller=/^(?:Team )?Time[ -]?out(?: #\d+)? by (.{1,70}?)(?: at \d{1,2}:\d{2}|[.!]?$)/i.exec(announcement)?.[1]?.trim().toLowerCase();
 const teams=caller&&!/^(?:Official|TV|Media|Injury)/i.test(type)?(game.teams||[]).filter(t=>[t.code,t.name].some(v=>v&&String(v).trim().toLowerCase()===caller)):[];
 const team=teams.length===1&&/^[A-Z0-9]{2,5}$/i.test(teams[0].code??'')?teams[0]:null;
 const kind='football-timeout',status=team?'team':/^Official/i.test(type)?'official':'neutral';
 const code=team?String(team.code).toUpperCase():null,colour=safeTeamColor(team?.color,'#7f9ca9'),context=surfacePlayContext(game),playId=String(p.id);
 return {kind,football:true,key:JSON.stringify([context,playId]),signature:JSON.stringify([kind,status,code,colour,p.revision,p.text]),context,playId,play:p,duration:FOOTBALL_TIMEOUT_MS,timeout:{status,code},teamId:team?.id??null,colour,caption:code?`${code} timeout · illustrative referee signal`:status==='official'?'Official timeout · illustrative referee signal':'Timeout · illustrative referee signal'};
}
function renderFootballTimeoutScene(r){
 const {status,code}=r.timeout;
 const body='<g shape-rendering="crispEdges"><path fill="#0c1418" d="M-12-1h24v17h-4v12h-6V17h-4v11h-6V16h-4z"/><path fill="#f3f4eb" d="M-10 0h20v14h-20z"/><path fill="#192329" d="M-8 0h4v14h-4zM0 0h3v14H0zM6 0h3v14H6z"/><path fill="#33424a" d="M-7 16h5v10h-5zM2 16h5v10H2z"/><path fill="#e4e6db" d="M-8 26h7v3h-7zM2 26h7v3H2z"/><path fill="#b87e5d" d="M-5-10h10v9H-5z"/><path fill="#f1c09b" d="M-4-10h7v7h-7z"/><path fill="#f3f4eb" d="M-5-15h10v3h3v3H-7v-3h2z"/><path fill="#192329" d="M-7-10H8v2H-7z"/></g>';
 const down='<path d="M-12 1l-4 10m28-10 4 10" stroke="#e5e7df" stroke-width="4"/><path d="M-16 10v4m32-4v4" stroke="#e0a37f" stroke-width="4"/>';
 const cross='<path d="M-10 2l-6-7 6-11 12-6M10 2l6-7-6-12-12-6" stroke="#09171c" stroke-width="7" fill="none"/><path d="M-10 2l-6-7 6-11 9-5M10 2l6-7-6-12-9-5" stroke="#f1f2eb" stroke-width="4" fill="none"/><path d="M-2-22l6-2m-2 1-6-2" stroke="#e0a37f" stroke-width="4"/>';
 const tap='<path d="M-10 2l-6 11M10 2l7-10-5-10L3-18" stroke="#f1f2eb" stroke-width="4" fill="none"/><path d="M5-18H1" stroke="#e0a37f" stroke-width="4"/>';
 const badge=code?`<g class="football-timeout-badge" transform="translate(0 -55)"><rect x="-39" y="-11" width="78" height="20" rx="4" fill="#102026" stroke="${r.colour}" stroke-width="2"/><text x="0" y="3" text-anchor="middle" fill="#f4f7ef" font-size="10" font-weight="900" letter-spacing="1">${esc(code)} TIMEOUT</text></g>`:'';
 return `<g class="surface-retro-layer football-timeout-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="football-timeout" data-timeout-kind="${status}" aria-label="${esc(r.caption)}"><g transform="translate(400 143)"><g class="football-timeout-ref"><g transform="scale(1.33)">${badge}${body}<g class="football-timeout-rest">${down}</g><g class="football-timeout-cross">${cross}</g>${status==='official'?`<g class="football-timeout-tap">${tap}</g>`:''}</g></g></g></g>`;
}

// Ordinary player scenes may loop; scoring, officials-only signals, and
// shootouts remain tied to the live-event path, never tune-in playback.
export function loopingSurfacePlay(plan){
 if(!plan||plan.play.scoringType||plan.play.scoringPlay||plan.play.footballCallScoring)return false;
 return plan.football?
   plan.kind!=='football-timeout'&&!plan.call?.signal&&!plan.call?.periodBreak&&!['extra-point','field-goal'].includes(plan.kind)&&!/^try-/.test(plan.call?.branch??''):
   plan.kind!=='goal'&&plan.kind!=='shootout'&&(plan.kind!=='stoppage'||Boolean(plan.goalieCover));
}
const phaseNumber=value=>{
 const label=String(value??'').trim();
 const match=/^(?:[PQ]([1-9][0-9]*)|([1-9][0-9]*)(?:st|nd|rd|th)(?: +(?:period|quarter))?|([1-9][0-9]*))$/i.exec(label);
 return match?Number(match[1]||match[2]||match[3]):null;
};
const playPeriod=p=>typeof p?.time==='string'?phaseNumber(p.time.split('·')[0]):null;
const before=(a,b)=>{
 if(Number.isSafeInteger(a?.sourceSequence)&&Number.isSafeInteger(b?.sourceSequence))return a.sourceSequence<b.sourceSequence;
 const time=p=>typeof p?.sourceTimestamp==='number'?p.sourceTimestamp:Date.parse(p?.sourceTimestamp||'');
 return Number.isFinite(time(a))&&Number.isFinite(time(b))&&time(a)<time(b);
};
const playbackBarrier=p=>Boolean(p?.scoringType||p?.scoringPlay||p?.footballCallScoring||p?.shootoutPhase||
  /\b(?:goal|touchdown|extra point|two[ -]point conversion|period end|end period|quarter end|end quarter|halftime|shootout)\b/i.test(String(p?.type||''))||
  /\b(?:touchdown|scores? a goal|extra point is good)\b/i.test(String(p?.text||'')));
// The delayed feed can lead with a non-playing row when a game rotates in.
// Rebuild only from that game's positively ordered, same-period play window.
export function surfaceRotationLoop(game){
 if(!['NHL','NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||game.statsStale||game.scoreboardStale||game.displayFrozen||surfaceBreak(game))return null;
 const period=phaseNumber(game.period),plays=game.liveDetails?.plays??game.plays??[],head=plays[0];
 if(!period||period!==playPeriod(head)||playbackBarrier(head)||loopingSurfacePlay(surfacePlay(game)))return null;
 let newer=head;
 const seen=new Set([String(head.id)]);
 for(const play of plays.slice(1,8)){
  if(!play?.id||playPeriod(play)!==period||!before(play,newer)||playbackBarrier(play))break;
  newer=play;
  if(seen.has(String(play.id)))continue;
  seen.add(String(play.id));
  const plan=surfacePlay(game,{rotationPlay:play});
  if(loopingSurfacePlay(plan))return plan;
 }
 return null;
}

export function surfacePlay(game,{confirmedGoal=false,confirmedGoalPlayId=null,rotationPlay=null}={}){
 if(!['NFL','NCAAF','NHL'].includes(game?.league)||game.status!=='inprogress'||!game.id||surfaceBreak(game)||game.statsStale||game.scoreboardStale||game.displayFrozen)return null;
 const plays=game.liveDetails?.plays??game.plays??[];
 const pinnedGoal=confirmedGoal&&game.league==='NHL'&&confirmedGoalPlayId!==null;
 const p=pinnedGoal?plays.find(q=>q.id===confirmedGoalPlayId&&q.scoringType==='goal'):rotationPlay??plays[0];if(!p?.id)return null;
 const call=footballCallPlan(game,p,{context:surfacePlayContext(game),verifiedOutcome:Boolean(surfaceOutcome(game,p))});if(call)return call;
 const timeout=footballTimeoutPlan(game,p);if(timeout)return timeout;
 const attempt=renderedHockeyAttempt(game,p);
 // Shootout attempts are not goals in open play. Do not turn an unknown
 // provider attempt into a generic saved shot based on its narrative.
 if(game.league==='NHL'&&['P5','SO','Shootout'].includes(game.period)&&(p.shootoutPhase||attempt?.kind==='shootout'||game.period!=='P5'||/shootout/i.test(game.detail||''))){
  if(!attempt||attempt.kind!=='shootout')return null;
  const team=game.teams.find(t=>String(t.id)===attempt.teamId),defender=game.teams.find(t=>String(t.id)!==attempt.teamId);
  if(!team||!defender)return null;
  const context=surfacePlayContext(game),playId=String(p.id);
  return {kind:'shootout',key:JSON.stringify([context,playId]),signature:JSON.stringify([attempt,p.revision,p.text]),context,playId,play:p,duration:NHL_SURFACE_RETRO_MS,
   colour:safeTeamColor(team.color,'#7f9ca9'),result:attempt.result,scene:{...RINK_NETS.right,end:'right',reaction:attempt.result,goalieColour:safeTeamColor(defender.color,'#7f9ca9')},
   caption:'Confirmed shootout attempt · illustrative one-on-one, not player tracking'};
 }
 const stoppage=surfaceStoppage(game,p);let outcome=surfaceOutcome(game,p);const creditedSave=outcome?.kind==='save',crease=verifiedGoalieCrease(game,p,outcome),shotNet=verifiedShotNet(game,p);
 const goal=confirmedGoal&&game.league==='NHL'&&p.scoringType==='goal'&&p.surfaceSketchInvalidReason!=='invalid-source'&&!/shootout/i.test(String(p.type?.text??p.type??''));
 if(pinnedGoal&&!goal)return null;
 // A credited save proves the goalie team, not which net they defend. Unknown
 // orientation permits only a schematic shot, not a verified goalie identity or end.
 if(outcome?.kind==='save'&&!crease)outcome=null;
 const fgDeclined=['NFL','NCAAF'].includes(game.league)&&p.type==='Field Goal Good'&&!p.footballCallPenalty&&
   /\bfield goal is good\b/i.test(p.text||'')&&/\bpenalty\b.{1,150}\bdeclined[.]?$/i.test(p.text||'');
 if(p.scoringType&&!goal||p.surfaceSketchInvalid&&!goal&&!(outcome&&p.surfaceSketchInvalidReason==='verified-turnover'||stoppage&&p.surfaceSketchInvalidReason==='verified-stoppage')||p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty&&!stoppage||p.isTurnover&&!outcome||/\b(no[ -]play|nullified|overturned|reversed|touchdown)\b/i.test(p.text||'')||!stoppage&&!fgDeclined&&/\bpenalt(?:y|ies)\b/i.test(p.text||''))return null;
 const type=String(p.type?.text??p.type??'').trim().toLowerCase(),football=game.league!=='NHL',kick=football?footballKick(game):null,kickStory=football?footballKickStory(game,p,type):null,kind=goal?'goal':stoppage?'stoppage':outcome?.kind||(kickStory?'kick-story':kick?'kick':(football?footballKinds:hockeyKinds).get(type));if(!kind)return null;
 if(p.scoringPlay&&!['field-goal','extra-point','goal'].includes(kind))return null;
 const team=(game.teams||[]).find(t=>String(t.id)===(outcome?.teamId||p.teamId)),context=surfacePlayContext(game),key=JSON.stringify(goal?[context,String(p.id),'confirmed-goal']:[context,String(p.id)]);
 if(goal&&!team)return null;
 const result={kind,football,duration:football?SURFACE_RETRO_MS:NHL_SURFACE_RETRO_MS,key,context,playId:String(p.id),teamId:team?.id??null,colour:safeTeamColor(team?.color,'#7f9ca9'),play:p,kick,kickStory,start:null,end:null,event:null,split:null,move:false,direction:0,caption:''};
 if(outcome&&football){
  result.end=point(p.end,game);result.caption=outcome.kind==='interception'?'Interception · reported return endpoint, not catch location':outcome.fromTeamId===outcome.toTeamId?'Fumble recovered by offense · reported final spot':'Fumble recovered by opponent · reported final spot';
  if(!result.end)result.caption+=' · location unavailable';
  const from=game.teams.find(t=>String(t.id)===outcome.fromTeamId),to=game.teams.find(t=>String(t.id)===outcome.toTeamId);
  if(from&&to&&game.teams.length===2){
   const interception=outcome.kind==='interception';
   result.turnover={branch:interception?'interception':from===to?'own-recovery':'opponent-recovery',fromColour:safeTeamColor(from.color,'#7f9ca9'),toColour:safeTeamColor(to.color,'#7f9ca9'),direction:from===game.teams[1]?-1:1};
   result.duration=FOOTBALL_TURNOVER_MS;
   const ruling=interception?'Interception':from===to?'Fumble recovered by offense':'Fumble recovered by opponent';
   result.caption=ruling+' · illustrative action, '+(result.end?'reported final spot marked separately':'final spot unavailable');
  }
 }else if(football){
  result.start=point(p.start,game);result.end=point(p.end,game);
  if(!kickStory&&team&&(result.start&&result.start.teamId!==String(team.id)||!['kick','kick-story','field-goal','extra-point'].includes(kind)&&result.end&&result.end.teamId!==String(team.id)))return null;
  const attackTeam=team?.id??result.start?.teamId??result.end?.teamId;
  result.direction=(game.teams||[]).findIndex(t=>String(t.id)===String(attackTeam))===1?-1:1;
  const same=result.start&&result.end&&result.start.teamId===result.end.teamId&&(!team||team.id===result.start.teamId);
  if(kind==='run'||kind==='sack')result.move=Boolean(same&&result.start.x!==result.end.x&&finite(p.statYardage)&&Math.abs((result.end.x-result.start.x)*result.direction-p.statYardage)<.01);
  if(footballContact(kind)&&team&&game.teams.length===2){
   const defender=game.teams.find(t=>String(t.id)!==String(team.id));
   if(defender){
    const yd=p.statYardage,consistent=finite(yd)&&(!same||Math.abs((result.end.x-result.start.x)*result.direction-yd)<.01);
    const ending=kind==='sack'?'sack':!consistent?'finish':yd<0?'loss':yd===0?'no-gain':yd>=12?'long-gain':'gain';
    result.driveContact={ending,defenderColour:safeTeamColor(defender.color,'#a7aeb1')};
    result.duration=FOOTBALL_OUTCOME_MS;
   }
  }
  const split=p.passSplit;
  if(kind==='pass'&&same&&split?.source==='ESPN'&&split.sourceField==='yardsAfterCatch'&&split.gameId===game.id&&split.playId===String(p.id)&&split.teamId===result.start.teamId&&finite(split.yardsAfterCatch)&&split.yardsAfterCatch>=0&&split.yardsAfterCatch<=109&&finite(p.statYardage)&&split.totalYards===p.statYardage&&Math.abs((result.end.x-result.start.x)*result.direction-p.statYardage)<.01){
   const x=result.end.x-result.direction*split.yardsAfterCatch;
   if(x>=0&&x<=100)result.split={x,yardsAfterCatch:split.yardsAfterCatch,derivedAirYards:p.statYardage-split.yardsAfterCatch};
  }
  if(passKind(kind)||scoringKick(kind))result.duration=FOOTBALL_OUTCOME_MS;
  if(scoringKick(kind)){
   result.kickResult=type.endsWith(' blocked')?'blocked':type.endsWith(' missed')?'missed':'good';
   if(result.kickResult==='blocked'&&team)result.blockerColour=safeTeamColor(game.teams.find(t=>String(t.id)!==String(team.id))?.color,'#a7aeb1');
  }
  result.caption=kind==='pass'?result.split?'Catch depth derived from reported yards after catch · lane illustrative':'Illustrative completion · catch location not supplied':kind==='incomplete'?'Illustrative incompletion · landing spot not supplied':scoringKick(kind)?'Reported kick result · illustrative flight':!result.start&&!result.end?'Illustrative pose only · location not supplied':result.move?'Reported start/end · lane illustrative, not player tracking':'Illustrative action at reported spot · flight not tracked';
  if(kickStory){
   result.duration=FOOTBALL_KICK_STORY_MS;
   result.caption=(kickStory.kind==='punt'?'Punt':'Kickoff')+' · '+({'fair-catch':'fair catch',return:'returned',touchback:'touchback'}[kickStory.branch])+' · illustrative flight and ending';
  }
  if(result.driveContact)result.caption=(kind==='sack'?'Reported sack':'Reported rush')+' · '+(result.move?'reported start and end, illustrative contact':result.end?'reported final yard line, illustrative contact':'illustrative contact; final yard line unavailable');
 }else{
  const e=p.event;
  if(e&&finite(e.x)&&finite(e.y)&&Math.abs(e.x)<=100&&Math.abs(e.y)<=42.5&&e.playId===String(p.id)&&(!e.teamId||e.teamId===p.teamId))result.event={x:e.x,y:e.y};
  // Source orientation is preserved. The crease is an illustrative anchor;
  // neither it nor the pose asserts a tracked goalie coordinate.
  if(outcome?.kind==='save'){result.crease=crease;result.shooterColour=safeTeamColor((game.teams||[]).find(t=>String(t.id)===p.teamId)?.color,'#7f9ca9');}
  if(['shot','save'].includes(kind)&&shotNet){
   result.shotNet=shotNet;
   if(result.event){const x=45+(result.event.x+100)*3.55,y=142-result.event.y*224/85,toX=kind==='save'?shotNet.poseX+13*shotNet.facing:shotNet.goalX+44*shotNet.facing;
    // Stop outside the crease. A behind-net or already-in-crease origin cannot
    // safely support this simple illustrative segment, so keep its static pin.
    if((x-toX)*shotNet.facing>10)result.flight={x,y,toX,toY:142,direction:-shotNet.facing};
   }
  }
  if(['shot','missed','goal','save'].includes(kind)&&team&&game.teams.length===2){
   const defender=kind==='save'?team:game.teams.find(t=>String(t.id)!==String(team.id));
   // The feed does not always supply rink orientation. In that case the end
   // is a visual choice only; the reported source pin stays independent.
   if(defender){
    const end=shotNet?.end??(result.event?.x<0?'left':'right');
    const reaction=kind==='goal'?'goal':kind==='missed'?'miss':creditedSave||type==='shot on goal'||/\b(?:saved|save) by\b/i.test(p.text||'')?'save':'shot';
    result.shotScene={end,...RINK_NETS[end],estimated:!shotNet,reaction,emptyNet:goal&&attempt?.kind==='empty-net',goalieColour:safeTeamColor(defender.color,'#7f9ca9')};
   }
  }
  if(kind==='faceoff'){
   // A faceoff's location does not require a credited winner. Many legitimate
   // rows do not have one, and must not use the generic free-position skater.
   result.faceoffDot=rinkFaceoffDot(result.event,p);
   const skaters=game.teams||[];
   if(skaters.length===2&&skaters.every(t=>t?.id!=null)&&new Set(skaters.map(t=>String(t.id))).size===2)
    result.pair=skaters.map(t=>({id:String(t.id),colour:safeTeamColor(t.color,'#7f9ca9'),winner:outcome?.kind==='faceoff'&&String(t.id)===outcome.teamId}));
   else return null;
  }
  result.caption=kind==='faceoff'?(outcome?.kind==='faceoff'?'Verified faceoff winner':'Faceoff')+(result.faceoffDot.estimated?' · illustrative location estimated':' · illustrative marked faceoff spot'):outcome?.kind==='save'?'Verified save · illustrative defending crease; shooter at reported point':result.flight?'Reported shot origin · illustrative flight toward verified net, not a tracked puck path':result.event?'Reported event point · illustrative pose, no puck path':'Illustrative pose only · location not supplied';
  if(result.shotScene&&kind!=='save')result.caption=(kind==='goal'?(result.shotScene.emptyNet?'Confirmed empty-net goal · illustrative puck':'Confirmed goal · illustrative puck and goalie'):kind==='missed'?'Missed shot · illustrative puck wide of net':'Illustrative shot and generic crease goalie')+' · puck not tracked'+(result.shotScene.estimated?' · net estimated':'')+(result.event?'':' · location not supplied');
 }
 if(!football&&team&&['check','blocked','giveaway','takeaway'].includes(kind)){
  result.contact=hockeyContactPlan(game,p,kind,team,result.event);
  result.caption=result.contact.caption;
 }
 if(stoppage){
  result.stoppage=stoppage;
  result.caption='Confirmed stoppage · illustrative referee position, not tracking';
  if(['Goalie Stopped','Puck Frozen'].includes(stoppage.reason)){
   // Pick a nearby net only when the exact play has an end-zone coordinate.
   // Net ownership is never inferred; this is a schematic scene, not tracking.
   const end=stoppage.creaseHint==='left'?'left':'right';
   const goalie=(p.participants||[]).filter(a=>a.role==='goalie'&&a.id&&a.teamId);
   const credited=goalie.length===1?game.teams.find(t=>String(t.id)===goalie[0].teamId):null;
   result.goalieCover={end,...RINK_NETS[end],colour:safeTeamColor(credited?.color,'#5d8196')};
   result.caption='Confirmed puck freeze · illustrative goalie cover near a net, not player tracking';
  }
 }
 if(outcome)result.outcome=outcome;
 result.signature=JSON.stringify([result.kind,result.teamId,result.colour,result.start,result.end,result.event,result.split,...(result.kickStory?[result.kickStory]:[]),...(result.turnover?[result.turnover]:[]),...(result.driveContact?[result.driveContact]:[]),...(scoringKick(result.kind)?[result.kickResult,result.blockerColour]:[]),p.revision,p.text,...(outcome?[outcome]:[]),...(result.shotNet?[result.shotNet,result.flight??null]:[]),...(result.shotScene?[result.shotScene]:[]),...(result.pair?[result.pair,result.faceoffDot]:[]),...(result.contact?[result.contact]:[]),...(stoppage?[stoppage,result.goalieCover??null]:[])]);return result;
}
const footballArt=renderFootballPlayer;
const hockeyArt=renderHockeySkater,goalieArt=renderHockeyGoalie;
const n=v=>Math.round(v*100)/100;
// The football layer is a miniature reenactment. The separate field markers
// remain authoritative; never turn completed gain into assumed throw distance.
const fx=p=>100+p.x*6;
const fitFootball=x=>Math.max(80,Math.min(720,x));
const place=(x,y,facing,body)=>`<g transform="translate(${n(x)} ${n(y)}) scale(${facing} 1)">${body}</g>`;
const pixelBall='<path d="M-9-2h3v-3H6v3h3v4H6v3H-6V2h-3Z" fill="#b96d39" stroke="#fff1c9" stroke-width="1.5"/><path d="M-4 0h8m-6-2v4m4-4v4" stroke="#fff1c9" stroke-width="1.25"/>';
const ballTrail='<path class="fb-ball-tail" d="M-16 0h7" stroke="#fff1c9" stroke-width="2" opacity=".55"/>';
function flightBall(from,mid,to,facing,branch){
 const vars=`--fb-mid-x:${n(mid[0]-from[0])}px;--fb-mid-y:${n(mid[1]-from[1])}px;--fb-end-x:${n(to[0]-from[0])}px;--fb-end-y:${n(to[1]-from[1])}px;--fb-bounce-x:${facing*11}px`;
 return `<g transform="translate(${n(from[0])} ${n(from[1])})"><g class="fb-flight fb-flight-${branch}" style="${vars}"><g transform="scale(${facing} 1)">${ballTrail}${pixelBall}</g></g></g>`;
}
function impact(x,y,kind){
 return `<g transform="translate(${n(x)} ${n(y)})"><g class="fb-impact fb-impact-${kind}" fill="none" stroke="${kind==='good'?'#f7e387':'#fff0d6'}" stroke-width="2.5"><path d="M-11 6l-8 3m11-12-7-6m15 4v-8m8 10 7-6m-4 15 8 3"/></g></g>`;
}
function footballScene(r){
 const d=r.direction||1,c=r.colour,hasStart=Boolean(r.start),hasSplit=Boolean(r.split);
 const wrap=(branch,location,inner)=>`<g class="surface-retro-layer football-outcome-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="${r.kind}" data-football-ending="${branch}" data-football-location="${location}" aria-label="${esc(r.caption)}">${inner}</g>`;
 if(passKind(r.kind)){
  const caught=r.kind==='pass',anchored=hasSplit?'derived-catch-depth':'schematic',fallback=hasStart?fx(r.start):400-d*65,qx=hasSplit?fitFootball(fallback-d*18):Math.max(d<0?175:80,Math.min(d>0?625:720,fallback)),qy=123;
  const cx=hasSplit?fitFootball(fx(r.split)):fitFootball(qx+d*101),cy=hasSplit?111:119,ex=hasSplit?fitFootball(fx(r.end)):cx;
  const passDir=Math.sign(cx-qx)||d,runDir=Math.sign(ex-cx)||d;
  const from=[qx+passDir*20,qy-22],to=caught?[cx,cy-21]:[cx,cy+25],mid=[from[0]+.56*(to[0]-from[0]),Math.max(45,Math.min(from[1],to[1])-(caught?22:18))];
  const qb=place(qx,qy,passDir,`<g class="fb-qb-rest">${footballArt(c,'throw-ready')}</g><g class="fb-qb-release">${footballArt(c,'pass')}</g><g class="fb-qb-follow">${footballArt(c,'throw-follow')}</g>`);
  const receiver=caught?`<g transform="translate(${n(cx)} ${n(cy)})"><g class="fb-receiver-ready"><g transform="scale(${-passDir} 1)">${footballArt(c,'catch-ready')}</g></g><g class="fb-receiver-catch"><g transform="scale(${-passDir} 1)">${footballArt(c,'catch')}</g></g><g class="fb-receiver-tuck${hasSplit&&ex!==cx?' fb-receiver-yac':''}" style="--fb-receiver-travel:${n(ex-cx)}px"><g transform="scale(${runDir} 1)">${footballArt(c,'run')}</g></g></g>`:'';
  return wrap(caught?'caught':'incomplete',anchored,qb+receiver+flightBall(from,mid,to,passDir,caught?'catch':'drop')+(!caught?impact(...to,'drop'):''));
 }
 const result=r.kickResult;
 const postX=d>0?733:67,postY=138;
 // Here the snap is a longitudinal reference, not the place a kick was struck.
 const sx=hasStart?fx(r.start)-d*(r.kind==='field-goal'?35:18):postX-d*(r.kind==='field-goal'?165:85);
 const x=fitFootball(d>0?Math.min(sx,postX-51):Math.max(sx,postX+51)),y=145;
 const from=[x+d*20,y-4],to=result==='blocked'?[from[0]+d*34,y-17]:result==='missed'?[postX+d*21,postY-29]:[postX,postY-27];
 const mid=result==='blocked'?[from[0]+d*18,y-19]:[from[0]+.52*(to[0]-from[0]),Math.max(43,Math.min(from[1],to[1])-41)];
 const post=`<g class="fb-uprights" transform="translate(${postX} ${postY})"><ellipse cy="9" rx="16" ry="4" fill="#172e23" opacity=".6"/><path d="M0 8V-12m-15 0h30m-30 0v-33m30 33v-33" stroke="#263d2e" stroke-width="6" fill="none"/><path class="fb-uprights-ink" d="M0 7V-12m-15 0h30m-30 0v-33m30 33v-33" stroke="#f4d66e" stroke-width="3.5" fill="none"/></g>`;
 const kicker=place(x,y,d,`<g class="fb-kicker">${footballArt(c,r.kind)}</g>`);
 const blocker=result==='blocked'&&r.blockerColour?place(to[0]+d*8,y+12,-d,`<g class="fb-blocker">${footballArt(r.blockerColour,'celebrate')}</g>`):'';
 return wrap(result,'schematic',post+kicker+blocker+flightBall(from,mid,to,d,result)+(result==='missed'?'':impact(...to,result)));
}
// Longitudinal start/end are the feed's existing yard-line references.
// The lane, defender, and finishing pose are schematic, never tracking data.
function footballContactScene(r){
 const d=r.direction||1,c=r.colour,branch=r.driveContact.ending;
 const x=r.end?fx(r.end):r.start?fx(r.start):400;
 const y=122;
 const from=r.move?fx(r.start)-x:0;
 const retreat=branch==='loss'||branch==='sack';
 // Approach from ahead, or alongside when there is no room at the end line.
 const side=x+d*76>=43&&x+d*76<=757?d:-d;
 const finishX=side*40,impactX=side*25;
 const runnerFacing=r.kind==='sack'?side:r.move?Math.sign(r.end.x-r.start.x):d;
 const runner=place(0,0,runnerFacing,footballArt(c,r.kind));
 const defender=place(0,0,-side,footballArt(r.driveContact.defenderColour,'defender'));
 const dust='<path d="M-17 2h6v-4h5v4h-5v3h-6Zm17-8h5v-4h5v4h-5v4H0ZM8 7h5V4h8v3h-8v3H8Z" fill="#e9dea1"/>';
 const vars=`--retro-from:${n(from)}px;--fb-contact-side:${side};--fb-contact-impact:${impactX}px;--fb-contact-rest:${finishX}px;--fb-contact-rush:${side*80}px;--fb-contact-lean:${d*(retreat?-12:17)}deg;--fb-contact-drop:${retreat?14:branch==='no-gain'?8:12}px`;
 return `<g class="surface-retro-layer football-contact-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="${r.kind}" data-football-contact="${branch}" data-football-location="${r.move?'reported-start-end':r.end?'reported-final':'schematic'}" aria-label="${esc(r.caption)}" style="${vars}"><g transform="translate(${n(x)} ${y})"><ellipse class="fb-contact-shadow" cy="19" rx="21" ry="5" fill="#152f1b" opacity=".44"/><g class="fb-contact-defender"><g class="fb-contact-defender-pose">${defender}</g></g><g class="fb-contact-carrier"><g class="fb-contact-carrier-pose">${runner}</g></g><g transform="translate(${side*16} 16)"><g class="fb-contact-dust">${dust}</g></g></g></g>`;
}
// Schematized mini-replay; the independent field marker, never this patch of
// ground, shows the reported final spot. Neither contact nor catch is tracked.
function renderFootballTurnover(r){
 const {branch,fromColour,toColour,direction}=r.turnover;
 const pick=branch==='interception';
 const actor=(x,y,facing,role,colour,before,after)=>place(x,y,facing,
  `<g class="fb-turn-${role}-initial">${footballArt(colour,before)}</g><g class="fb-turn-${role}-settled">${footballArt(colour,after)}</g>`);
 const origin=actor(pick?-76:-44,104,1,'origin',fromColour,pick?'throw-ready':'run',pick?'pass':'ball-lost');
 const claimant=actor(pick?54:37,111,-1,'claimant',toColour,pick?'catch-ready':'recover-ready',pick?'interception':'fumble');
 const ball=`<g transform="translate(${pick?-56:-32} ${pick?84:90})"><g class="fb-turn-flight">${pixelBall}</g></g>`;
 const cue=`<g transform="translate(${pick?52:25} ${pick?92:126})"><g class="fb-turn-cue" fill="#f5e6a9"><path d="M-13 1h7v-3h5v3h-5v3h-7Zm20-5h6v3H7Zm3 7h8v3h-8Z"/></g></g>`;
 const ground='<ellipse cx="0" cy="132" rx="124" ry="22" fill="#172d25" fill-opacity=".55" stroke="#f5e6ba" stroke-opacity=".28" stroke-dasharray="3 5"/>';
 return `<g class="surface-retro-layer football-turnover-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="${r.kind}" data-football-turnover="${branch}" data-football-location="schematic" aria-label="${esc(r.caption)}"><g transform="translate(400 14) scale(${direction} 1)">${ground}${origin}${claimant}${ball}${cue}</g></g>`;
}

// Tiny kick vignette, not a reconstruction of an unreported flight path.
function renderFootballKickStory(r){
 const {kind,branch,direction,kicker,receiver}=r.kickStory;
 const dead=branch==='touchback', fair=branch==='fair-catch';
 const kickerArt=place(-77,117,1,`<g class="fb-story-kicker">${footballArt(kicker,'field-goal')}</g>`);
 const reply=dead?'':place(72,118,-1,`<g class="fb-story-await">${footballArt(receiver,fair?'celebrate':'catch-ready')}</g><g class="fb-story-held">${footballArt(receiver,fair?'catch':'run')}</g>`);
 const endzone=dead?'<g class="fb-story-zone"><path d="M59 96H116V148H59Z" fill="#456955" stroke="#f3e6ac" stroke-width="2"/><path d="M73 145l34-45m-18 45 24-32m-52 16 19-25" stroke="#c5dcb7" opacity=".5"/></g>':'';
 const phase=`<g transform="translate(-54 115)"><g class="fb-story-flight">${pixelBall}</g></g>`;
 return `<g class="surface-retro-layer football-kick-story" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="kick-story" data-football-kick-kind="${kind}" data-football-kick-ending="${branch}" data-football-location="schematic" aria-label="${esc(r.caption)}"><g transform="translate(400 14) scale(${direction} 1)">${endzone}${kickerArt}${reply}${phase}</g></g>`;
}

// Contact miniatures use bounded schematic staging. The source pin remains
// in the rink's coordinate frame even when the scene is fitted off the boards.
function hockeyContactPlan(game,p,kind,team,event){
 const t=String(team.id),other=game.teams.find(q=>String(q.id)!==t),otherId=String(other?.id??'');
 const context=game.liveDetails?.scoringContext;
 const exact=context?.source==='ESPN'&&context.gameId===game.id&&context.eventId===game.eventId&&context.competitionId===game.competitionId&&context.startsAt===game.startsAt&&JSON.stringify(context.teamIds)===JSON.stringify(game.teams.map(q=>String(q.id)).sort());
 const credit=(role,id)=>{
  const hits=exact?(p.participants||[]).filter(a=>a.role===role):[];
  if(hits.length!==1||!hits[0].id||!(id?hits[0].teamId===id:[t,otherId].includes(hits[0].teamId)))return null;
  return hits[0].teamId;
 };
 const colourFor=id=>safeTeamColor(id===t?team.color:id===otherId?other?.color:null,'#586c87');
 let first=t,second=null,claimed=false,generic='generic second skater';
 if(kind==='check'){second=otherId;generic='second skater is illustrative';}
 if(kind==='blocked'){
  const shooter=credit('shooter'),blocker=credit('blocker');
  first=shooter&&shooter!==blocker?shooter:null;second=blocker&&blocker!==shooter?blocker:null;
  generic=[!first?'generic shooter':'',!second?'generic blocker':''].filter(Boolean).join(' and ')||'credited shooter and blocker teams';
 }
 if(kind==='takeaway'){second=otherId;generic='possession credited to the takeaway team';}
 if(kind==='giveaway'){claimed=Boolean(other&&credit('recoverer',otherId));second=claimed?otherId:null;generic=claimed?'opponent recovery reported':'recovery not shown';}
 const label={check:'Reported hit',blocked:'Reported blocked shot',takeaway:'Reported takeaway',giveaway:'Reported giveaway'}[kind];
 return {first:colourFor(first),second:colourFor(second),claimed,caption:`${label} · schematic action and ${generic}${event?' · separate reported location pin':' · location not supplied'}`};
}
function renderHockeyContact(r){
 const v=r.contact;
 const pin=r.event?{x:45+(r.event.x+100)*3.55,y:142-r.event.y*224/85}:null;
 const x=Math.max(195,Math.min(605,pin?.x??400)),y=Math.max(123,Math.min(188,(pin?.y??151)-9)),d=(pin?.x??400)>400?-1:1;
 const actor=(side,at,colour,pose,facing,dy=0)=>`<g data-contact-skater="${side}" transform="translate(${at} ${dy})"><g class="retro-contact-${side}"><g transform="scale(${facing} 1)">${hockeyArt(colour,pose)}</g></g></g>`;
 const puck=(x,y)=>`<g class="retro-contact-puck-anchor" transform="translate(${x} ${y})"><g class="retro-contact-puck"><path d="M-14-1h8" stroke="#e2fffd" stroke-width="2" opacity=".8" stroke-linecap="round"/><circle r="5.5" fill="#101d26" stroke="#f5fffb" stroke-width="2"/></g></g>`;
 const spray=(x,y)=>`<g transform="translate(${x} ${y})"><g class="retro-contact-spray" fill="#eafffb" stroke="#38647b" stroke-width="1.2" shape-rendering="crispEdges"><path d="M-37 6h10v3h-10zm9-8h7v3h-7zm18-7h4v5h-4zm13 8h9v3H3zm13-6h6v4h-6zm9 11h11v3H25z"/><path d="M-20 6h9v3h-9zm18 4h9v3h-9zm17-8h6v3h-6z" fill="#a4dde5"/></g></g>`;
 let visual;
 if(r.kind==='check')visual=actor('second',52,v.second,'check',-1,4)+actor('first',-52,v.first,'check',1)+spray(0,21);
 if(r.kind==='blocked')visual=actor('first',-95,v.first,'shot',1)+actor('second',31,v.second,'blocked',-1,4)+puck(-62,20)+spray(25,20);
 if(r.kind==='giveaway')visual=actor('first',-64,v.first,'giveaway',1)+(v.claimed?actor('second',62,v.second,'takeaway',-1,1):'')+puck(-35,18)+(v.claimed?spray(33,19):'');
 if(r.kind==='takeaway')visual=actor('second',53,v.second,'check',-1,2)+actor('first',-50,v.first,'takeaway',1)+puck(20,19)+spray(8,20);
 const marker=pin?`<path class="retro-location-pin" d="M${n(pin.x)} ${n(pin.y)} L${n(x)} ${n(y+26)}" stroke="#e2eee7" stroke-width="1" stroke-dasharray="2 2"/><circle data-retro-reported-point="" cx="${n(pin.x)}" cy="${n(pin.y)}" r="3" fill="none" stroke="#e2eee7"/>`:'';
 return `<g class="surface-retro-layer retro-contact-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="${r.kind}" data-contact-claim="${r.kind==='takeaway'||v.claimed?'reported':'none'}" data-contact-location="${pin?'reported-pin-schematic-action':'schematic'}" aria-label="${esc(r.caption)}">${marker}<g transform="translate(${n(x)} ${n(y)}) scale(${d} 1)">${visual}</g></g>`;
}
export function renderSurfacePlay(game,{plan=surfacePlay(game)}={}){
 if(!plan)return '';const r=plan,c=r.colour,p=r.play;
 if(r.kind==='football-timeout')return renderFootballTimeoutScene(r);
 if(r.kind==='football-call')return renderFootballCallScene(r);
 if(r.contact)return renderHockeyContact(r);
 if(r.kind==='shootout')return renderShootoutAttempt(r);
 if(r.turnover)return renderFootballTurnover(r);
 if(r.kickStory)return renderFootballKickStory(r);
 if(r.driveContact)return footballContactScene(r);
 if(r.football&&(passKind(r.kind)||scoringKick(r.kind)))return footballScene(r);
 if(r.goalieCover){
  const g=r.goalieCover;
  return `<g class="surface-retro-layer retro-goalie-cover" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="stoppage" data-goalie-cover="${g.end}" aria-label="${esc(r.caption)}"><g transform="translate(${g.poseX} ${g.poseY}) scale(${.82*g.facing} .82)"><circle class="goalie-cover-puck" cx="35" cy="17" r="5.5" fill="#142936" stroke="#effbf8" stroke-width="2"/>${goalieArt(g.colour,{cover:true})}</g></g>`;
 }
 if(r.kind==='stoppage')return `<g class="surface-retro-layer" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="stoppage" aria-label="${esc(r.caption)}"><g transform="translate(400 180)"><g class="surface-retro-action retro-stoppage">${renderHockeyReferee(r.stoppage?.reason)}</g></g></g>`;
 if(r.pair&&r.faceoffDot){
  const {x,y,id}=r.faceoffDot,winner=r.pair.findIndex(t=>t.winner);
  const sweep=winner===0?-68:winner===1?68:0;
  const pair=r.pair.map((t,i)=>`<g class="retro-faceoff-skater" data-faceoff-team="${esc(t.id)}" data-faceoff-winner="${t.winner}" transform="translate(${i?32:-32} -14) scale(${i?-.9:.9} .9)">${t.winner?`<g class="retro-faceoff-collect"><ellipse class="retro-faceoff-winner" cx="0" cy="24" rx="22" ry="6" fill="none" stroke="#849521" stroke-width="3"/><g class="retro-faceoff-turn">${hockeyArt(t.colour,'faceoffWinner')}</g></g>`:hockeyArt(t.colour,'faceoff')}</g>`).join('');
  return `<g class="surface-retro-layer" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="faceoff" aria-label="${esc(r.caption)}"><g class="surface-retro-action retro-faceoff-pair" data-faceoff-dot="${id}" transform="translate(${x} ${y})">${pair}<circle class="retro-faceoff-puck"${winner<0?'':` data-faceoff-finish style="--faceoff-x:${sweep}px"`} r="4" fill="#172c35" stroke="#fff" stroke-width="1.5"/></g></g>`;
 }
 let x=400,y=132,from=0,located=false,body='';
 if(r.football){
  const anchor=['kick','field-goal','extra-point'].includes(r.kind)?r.start:['pass','incomplete'].includes(r.kind)?r.start||r.end:r.end||r.start;
  if(anchor){x=100+anchor.x*6;located=true;}
  if(r.move)from=(r.start.x-r.end.x)*6;
  if(r.kind==='kick'){
   const d=r.direction===-1?-1:1;
   const art=renderRetroKick(r.kick,{colour:c}).match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1];
   return `<g class="surface-retro-layer" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="kick" data-field-kick-kind="${esc(r.kick.kind)}" aria-label="Illustrative ${r.kick.kind} pose${located?' at reported spot':', location unavailable'}"><g transform="translate(${n(x-d*49.5)} ${n(y-48.6)}) scale(${d} 1)"><svg width="72" height="68.4" viewBox="0 0 80 76"><g class="surface-retro-kick" data-kick-banner-kind="${r.kick.kind}">${art}</g></svg></g>${located?'':`<text x="400" y="162" text-anchor="middle" class="surface-retro-note">POSE ONLY · LOCATION UNAVAILABLE</text>`}</g>`;
  }
  body=footballArt(c,r.kind);
 }else{if(r.event){x=45+(r.event.x+100)*3.55;y=142-r.event.y*224/85;located=true;}body=hockeyArt(r.kind==='save'?r.shooterColour:c,['save','goal'].includes(r.kind)?'shot':r.kind);}
 let poseY=located?Math.max(82,Math.min(226,y-16)):y,poseX=r.football?x:Math.max(80,Math.min(720,x));
 const scene=r.shotScene,shotEnd=r.shotNet??scene,shotDir=scene&&located?shotFacing(scene,x):shotEnd?-shotEnd.facing:1;
 const pin=located&&!r.football?{x,y}:null;
 const shotPose=scene?fitShotShooter(
  located?x:scene.goalX+170*scene.facing,located?y:174,shotDir
 ):null;
 if(shotPose){poseX=shotPose.x;poseY=shotPose.y;}
 else if(!r.football){const fitted=fitHockeyArt(poseX,poseY,{left:-42,right:42,top:-46,bottom:26});poseX=fitted.x;poseY=fitted.y;}
 // Keep the source location pin exact, including near the boards. Reported
 // descriptions belong to the play banner below the rink, not on the ice.
 const callout=(!r.football&&located?`<path class="retro-location-pin" d="M${n(x)} ${n(y)}L${n(poseX)} ${n(poseY+17)}" stroke="#e2eee7" stroke-width="1" stroke-dasharray="2 2"/><circle cx="${n(x)}" cy="${n(y)}" r="3" fill="none" stroke="#e2eee7"/>`:'');
 const approach=shotPose?fitHockeyArt(poseX-shotDir*32,poseY+9,{left:-42*shotPose.scale,right:42*shotPose.scale,top:-46*shotPose.scale,bottom:26*shotPose.scale}):null;
 const shooter=r.kind!=='save'||located?`<g${r.kind==='save'?' data-save-shooter="true"':''} transform="translate(${n(poseX)} ${n(poseY)})"><g class="surface-retro-action retro-${r.kind==='save'?'shot':r.kind}${r.split?' retro-split-pass':''}${r.move?' retro-moving':''}${approach?' retro-shot-skate-in':''}" style="--retro-from:${n(from)}px;--retro-facing:${r.football?r.direction:1}${approach?';--skate-x:'+n(approach.x-poseX)+'px;--skate-y:'+n(approach.y-poseY)+'px':''}">${shotEnd?`<g transform="scale(${n(shotDir*(shotPose?.scale??1))} ${shotPose?.scale??1})">${body}</g>`:body}</g></g>`:'';
 const keeper=scene?.emptyNet?null:r.kind==='save'?r.crease:scene;
 const goalie=keeper?`<g data-goalie-crease="${keeper.end}" transform="translate(${keeper.poseX} ${keeper.poseY}) scale(${(scene ? .75 : .65)*keeper.facing} ${scene ? .75 : .65})"><g class="surface-retro-action retro-save">${goalieArt(scene?.goalieColour??c,{anticipate:r.kind!=='save'&&scene?.reaction!=='save',beaten:scene?.reaction==='goal',assumedSave:r.kind!=='save'})}</g></g>`:'';
 const flight=scene&&shotPose&&(r.kind!=='save'||located)?shotIllustration({
  scene,verified:Boolean(r.shotNet),pose:shotPose,pin
 }):'';
 return `<g class="surface-retro-layer" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="${r.kind}"${scene?.emptyNet?' data-empty-net="confirmed"':''} aria-label="${esc(r.caption)}">${callout}${shooter}${goalie}${flight}${r.football&&!located?`<text x="400" y="174" text-anchor="middle" class="surface-retro-note">POSE ONLY · LOCATION UNAVAILABLE</text>`:''}</g>`;
}

function renderShootoutAttempt(r){
 const scene=r.scene,pose={x:519,y:122,releaseX:553,releaseY:142};
 const carried='<circle class="retro-shootout-carry" cx="34" cy="20" r="5" fill="#142936" stroke="#fff" stroke-width="2"/>';
 const goalie=goalieArt(scene.goalieColour, {anticipate:r.result!=='save',beaten:r.result==='goal',assumedSave:true});
 return `<g class="surface-retro-layer retro-shootout-scene" data-surface-retro="${esc(r.key)}" data-surface-retro-signature="${esc(r.signature)}" data-retro-kind="shootout" data-shootout-result="${r.result}" aria-label="${esc(r.caption)}">
  <g transform="translate(${pose.x} ${pose.y})"><g class="retro-shootout-approach">${hockeyArt(r.colour,'shot')}${carried}</g></g>
  <g data-goalie-crease="right" transform="translate(${scene.poseX} ${scene.poseY}) scale(-.75 .75)">${goalie}</g>
  ${shotIllustration({scene,verified:false,pose,pin:null})}</g>`;
}
