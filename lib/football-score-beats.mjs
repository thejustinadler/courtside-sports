// Optional TV visual beats around already-confirmed football plays. None of
// these beat records is a scoring event. Keep this outside the score ledger.
export const FOOTBALL_TD_LEAD_MS=2600;
export const FOOTBALL_TRY_MS=1500;
const usable=(game,options)=>['NFL','NCAAF'].includes(game?.league)&&game?.status==='inprogress'&&
 Array.isArray(game.teams)&&game.teams.length===2&&
 !game.statsStale&&!game.scoreboardStale&&!game.displayFrozen&&
 options?.fresh===true&&options?.visible===true&&options?.showPlays===true&&!options?.reducedMotion&&!options?.blocked;
const id=x=>String(x??'');
const uid=(game,play,name)=>JSON.stringify([game.league,id(game.id),game.startsAt??null,id(play.id),name]);
const current=(game,play)=>id((game.liveDetails?.plays??game.plays??[])[0]?.id)===id(play?.id)&&Boolean(id(play?.id));
const leadPlayIsRecent=(game,play)=>{
 const list=game.liveDetails?.plays??game.plays??[], matches=list.filter(p=>id(p.id)===id(play?.id));
 if(!id(play?.id)||matches.length!==1)return false;
 const index=list.indexOf(matches[0]);
 // Permit only nearby dead-ball entries, never go back across another play.
 return index>=0&&index<=3&&list.slice(0,index).every(p=>{
  if(!p?.id||p.noPlay||p.retracted||p.cancelled||p.overturned||p.scoringType||p.surfaceSketchInvalidReason==='invalid-source')return false;
  if(Number.isSafeInteger(p.sourceSequence)&&Number.isSafeInteger(play.sourceSequence)&&p.sourceSequence<=play.sourceSequence)return false;
  if(p.time&&play.time&&p.time.split(' · ')[0]!==play.time.split(' · ')[0])return false;
  const type=String(p.type?.text??p.type??'').trim();
  return /^(?:(?:Official|Official's|Officials'|Team|TV|Media|Injury) )?Time[ -]?out$/i.test(type)||
   /^Extra Point (?:Good|Missed|Blocked)$/i.test(type)&&id(p.teamId)===id(play.teamId);
 });
};
const outfit=(game,teamId)=>{
 const actor=game.teams.find(t=>id(t.id)===id(teamId));
 if(!actor)return null;
 const colour=t=>/^#?[a-f0-9]{6}$/i.test(t.color??'')?'#'+t.color.replace(/^#/,''):'#7f9ca9';
 return {direction:actor===game.teams[1]?-1:1,colour:colour(actor),otherColour:colour(game.teams.find(t=>t!==actor))};
};

const returnLabels=new Map([
 ['32',['Kickoff Return Touchdown','kickoff']],['34',['Punt Return Touchdown','punt']],
 ['36',['Interception Return Touchdown','interception']],['39',['Fumble Return Touchdown','fumble']],
 ['80',['Sack Opp Fumble Recovery','fumble']],['40',['Blocked Punt Touchdown','blocked-punt']],
]);
export function confirmedFootballReturnScore(raw,record,play,game,{exact=false}={}){
 const defined=returnLabels.get(id(raw?.type?.id));
 if(!exact||!defined||defined[0]!==raw?.type?.text||raw.scoringPlay!==true||raw.scoringType?.name!=='touchdown'||
   play?.scoringType!=='touchdown'||!id(play.id)||id(raw.id)!==id(play.id)||id(record?.id)!==id(play.id)||
   raw.noPlay||raw.retracted||raw.cancelled||raw.overturned||raw.isPenalty||
   /\b(?:no[ -]play|nullified|overturned|reversed)\b/i.test(raw.text||''))return null;
 const start=id(raw.start?.team?.id),end=id(raw.end?.team?.id),scorer=id(record.team?.id);
 if(!start||!scorer||start===scorer||scorer!==end||scorer!==id(play.teamId)||
   !game.teams.some(t=>id(t.id)===start)||!game.teams.some(t=>id(t.id)===scorer))return null;
 return {gameId:game.id,startsAt:game.startsAt,playId:id(play.id),teamId:scorer,branch:defined[1]};
}
export function confirmedUntypedFootballFinish(raw,record,play,game,{exact=false}={}){
 const kind=raw?.type?.text;
 if(!exact||!['Pass Reception','Pass Completion','Rush','Touchdown'].includes(kind)||raw.scoringPlay!==true||
   raw.scoringType?.name!=='touchdown'||record?.scoringType?.name!=='touchdown'||play?.scoringType!=='touchdown'||
   !id(play.id)||id(raw.id)!==id(play.id)||id(record.id)!==id(play.id)||!id(play.teamId)||id(record.team?.id)!==id(play.teamId)||
   raw.isTurnover||raw.isPenalty||raw.noPlay||raw.cancelled||raw.retracted||raw.overturned||
   /\b(?:no[ -]play|nullified|overturned|reversed)\b/i.test(raw.text||''))return null;
 return {gameId:game.id,startsAt:game.startsAt,playId:id(play.id),teamId:id(play.teamId),method:kind.startsWith('Pass')?'pass':kind==='Rush'?'rush':'finish'};
}
const scoredMethod=(game,play)=>{
 const r=play.footballScoringFinish;
 return r&&r.gameId===game.id&&r.startsAt===game.startsAt&&r.playId===id(play.id)&&r.teamId===id(play.teamId)&&['pass','rush','finish'].includes(r.method)?r.method:null;
};
const scoredReturn=(game,play)=>{
 const r=play.footballReturnScore;
 return r&&r.gameId===game.id&&r.startsAt===game.startsAt&&r.playId===id(play.id)&&r.teamId===id(play.teamId)&&['kickoff','punt','interception','fumble','blocked-punt'].includes(r.branch)?r.branch:null;
};

export function touchdownLeadPlan(game,play,confirmed,options){
 if(!usable(game,options)||!leadPlayIsRecent(game,play)||options?.queueHeadMatch!==true||
    confirmed?.kind!=='touchdown'||id(confirmed.gameId)!==id(game.id)||
    id(confirmed.playId)!==id(play.id)||id(confirmed.teamId)!==id(play.teamId)||
    !id(confirmed.eventKey)||
    play.noPlay||play.retracted||play.cancelled||play.overturned||play.surfaceSketchInvalidReason==='invalid-source'&&!scoredReturn(game,play))return null;
 const returnKind=scoredReturn(game,play);
 const method=play.type==='Passing Touchdown'?'pass':play.type==='Rushing Touchdown'?'rush':returnKind?'return':scoredMethod(game,play);
 if(!method)return null;
 const colors=outfit(game,confirmed.teamId);
 return colors?{kind:'touchdown-lead',key:uid(game,play,'td-lead'),duration:FOOTBALL_TD_LEAD_MS,
  celebrationKey:id(confirmed.eventKey),method,returnKind,...colors}:null;
}

export function tryBeatPlan(game,play,evidence,options){
 if(!usable(game,options)||!current(game,play)||!evidence||
    id(evidence.playId)!==id(play.id)||id(evidence.teamId)!==id(play.teamId)||
    play.noPlay||play.retracted||play.cancelled||play.overturned||play.surfaceSketchInvalidReason==='invalid-source'&&!scoredReturn(game,play))return null;
 const colors=outfit(game,evidence.teamId);
 if(evidence.method==='kick'){
  if(!colors||evidence.source!=='espn-attached-pat'||evidence.attachedToTouchdown!==true||options.sameTouchdownCelebrationFinished!==true||
    play.scoringType!=='touchdown'||evidence.gameId!==game.id||evidence.startsAt!==game.startsAt||!['good','failed','blocked'].includes(evidence.outcome))return null;
  return {kind:'extra-point',key:uid(game,play,'extra-point'),duration:FOOTBALL_TRY_MS,method:'kick',outcome:evidence.outcome,...colors};
 }
 if(!['good','failed'].includes(evidence.outcome)||!['pass','rush'].includes(evidence.method))return null;
 if(evidence.attachedToTouchdown
    ?(evidence.source!=='espn-attached'||game.league!=='NFL'||options?.sameTouchdownCelebrationFinished!==true)
    :(evidence.source!=='espn-standalone'||game.league!=='NCAAF'||options?.freshPlayAdvance!==true))return null;
 return colors?{kind:'two-point',key:uid(game,play,'two-point'),duration:FOOTBALL_TRY_MS,
  method:evidence.method,outcome:evidence.outcome,...colors}:null;
}

export function attachedFootballTry(game,play){
 const evidence=play?.footballTry;
 return Boolean(evidence?.attachedToTouchdown===true&&evidence.gameId===game.id&&
   evidence.startsAt===game.startsAt&&id(evidence.playId)===id(play.id)&&
   id(evidence.teamId)===id(play.teamId)&&['espn-attached-pat','espn-attached'].includes(evidence.source));
}
// A local receipt from a just-finished takeover may hold the scorer in place.
export function touchdownHoldPlan(game,play,receipt,options){
 if(!usable(game,options)||!options.showCelebrations||!receipt?.hold||!current(game,play)||
   receipt.gameId!==game.id||receipt.startsAt!==game.startsAt||receipt.viewKey!==options.viewKey||
   id(receipt.playId)!==id(play.id)||id(receipt.teamId)!==id(play.teamId)||play.scoringType!=='touchdown'||
   play.noPlay||play.retracted||play.cancelled||play.overturned||
   attachedFootballTry(game,play))return null;
 const colors=outfit(game,receipt.teamId);
 return colors?{kind:'touchdown-hold',key:uid(game,play,'td-hold'),...colors}:null;
}

// Call only after rendering. An unsupported/missing node never delays the
// existing takeover. Do not mount a stale/replayed beat to manufacture a wait.
export class MountedFootballBeat{
 constructor(){this.seen=new Set();this.active=null;}
 sync(plan,{mounted=false,now=0,viewKey}={}){
  if(!plan||!mounted||!viewKey){this.active=null;return 0;}
  if(this.active?.key===plan.key&&this.active.viewKey===viewKey)
   return Math.max(0,this.active.started+plan.duration-now);
  this.active=null;
  if(this.seen.has(plan.key))return 0;
  this.seen.add(plan.key);while(this.seen.size>128)this.seen.delete(this.seen.values().next().value);
  this.active={key:plan.key,started:now,viewKey};
  return plan.duration;
 }
 stop(){this.active=null;}
}
