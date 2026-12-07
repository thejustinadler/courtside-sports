// Results come from the existing FightCenter resource, never scorecards,
// narrative, elapsed-time inference or a winner flag alone.
const METHODS=new Map([
 ['356:kotko',['finish','KO/TKO']],
 ['357:tko---doctors-stoppage',['finish',"TKO - Doctor's Stoppage"]],
 ['284:submission',['finish','Submission']],
 ['263:decision---unanimous',['decision','Decision - Unanimous']],
 ['262:decision---split',['decision','Decision - Split']],
 ['261:decision---majority',['decision','Decision - Majority']]
]);
// Bound source age separately from the viewer's uninterrupted observation gap.
// ESPN currently advertises an18s FightCenter cache; polls can add5s.
export const UFC_RESULT_SOURCE_MAX_AGE_MS=45000, UFC_RESULT_GRACE_MS=30000, UFC_RESULT_RECOVERY_MS=45000;
// FightCenter may supply an explicit empty JSON object before a decision.
const resultAbsent=r=>r===null||r===undefined||(typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===0);
const id=v=>typeof v==='string'&&/^\d+$/.test(v)?v:null;
export function ufcBoutIdentity(game){
 if(game?.league!=='UFC'||!id(game.eventId)||!id(game.competitionId)||game.teams?.length!==2)return null;
 const fighters=game.teams.map(t=>id(t.id));
 return fighters.every(Boolean)&&fighters[0]!==fighters[1]?`${game.eventId}:${game.competitionId}:${fighters.slice().sort().join(':')}`:null;
}
export function normalizeUfcResult(raw,game,{fetchedAt,now=Date.now(),stale=false}={}){
 const identity=ufcBoutIdentity(game),at=Date.parse(fetchedAt||'');
 if(!identity||game.status!=='final'||game.completionConfirmed!==true||game.scoreboardStale||stale||!Number.isFinite(at)||now<at||now-at>UFC_RESULT_SOURCE_MAX_AGE_MS||String(raw?.event?.id)!==game.eventId)return null;
 const bouts=Object.values(raw?.cards||{}).flatMap(c=>Array.isArray(c?.competitions)?c.competitions:[]).filter(c=>String(c.id)===game.competitionId);
 if(bouts.length!==1)return null;
 const c=bouts[0],type=c.status?.type,competitors=c.competitors;
 if(type?.name!=='STATUS_FINAL'||type.state!=='post'||type.completed!==true||competitors?.length!==2)return null;
 if(!game.teams.every(t=>competitors.filter(x=>String(x.id)===t.id&&String(x.athlete?.id)===t.id).length===1))return null;
 const winners=competitors.filter(t=>t.winner===true),losers=competitors.filter(t=>t.winner===false);
 if(winners.length!==1||losers.length!==1||game.teams.filter(t=>t.winner===true).length!==1||!game.teams.some(t=>t.id===String(winners[0].id)&&t.winner===true))return null;
 const r=c.status.result,definition=METHODS.get(`${r?.id}:${r?.name}`);
 if(!definition||r.displayName!==definition[1])return null;
 const [kind,method]=definition;
 const detail=kind==='finish'&&typeof r.displayDescription==='string'&&r.displayDescription.length<=80&&/^[A-Za-z][A-Za-z '\u2019()/-]*$/.test(r.displayDescription)?r.displayDescription.trim():null;
 const period=c.status.period,clock=c.status.displayClock;
 const validClock=typeof clock==='string'&&/^[0-5]:[0-5]\d$/.test(clock)&&Number(clock.split(':')[0])*60+Number(clock.split(':')[1])<=300;
 const finish=kind==='finish'&&Number.isInteger(period)&&period>=1&&period<=5&&validClock?{round:period,elapsed:clock}:null;
 return {identity,winnerId:String(winners[0].id),kind,method,detail,finish,fetchedAt,source:'ESPN FightCenter'};
}
// Only an identity-verified, fresh detail response explicitly awaiting its
// final method may open grace. Unknown methods, draws/NC, disagreement and
// source errors do not become "missing" and cannot wait into a winner reveal.
export function ufcResultAwaitingMethod(raw,game,{fetchedAt,now=Date.now(),stale=false}={}){
 const at=Date.parse(fetchedAt||'');
 if(!ufcBoutIdentity(game)||game.status!=='final'||game.completionConfirmed!==true||game.scoreboardStale||stale||!Number.isFinite(at)||now<at||now-at>UFC_RESULT_SOURCE_MAX_AGE_MS||String(raw?.event?.id)!==game.eventId||game.teams.filter(t=>t.winner===true).length!==1)return false;
 const rows=Object.values(raw?.cards||{}).flatMap(c=>Array.isArray(c?.competitions)?c.competitions:[]).filter(c=>String(c.id)===game.competitionId);
 if(rows.length!==1)return false;
 const c=rows[0],type=c.status?.type,competitors=c.competitors;
 if(competitors?.length!==2||!game.teams.every(t=>competitors.filter(x=>String(x.id)===t.id&&String(x.athlete?.id)===t.id).length===1))return false;
 if(['pre','in'].includes(type?.state)&&type.completed!==true&&resultAbsent(c.status?.result)&&competitors.every(t=>t.winner!==true))return true;
 if(type?.name!=='STATUS_FINAL'||type.state!=='post'||type.completed!==true||!game.teams.every(t=>competitors.find(x=>String(x.id)===t.id).winner===t.winner))return false;
 const r=c.status.result;
 if(r===undefined||r===null)return true;
 if(typeof r!=='object'||Array.isArray(r))return false;
 if(Object.keys(r).length===0)return true;
 // A partial known enum may arrive before all three exact fields. Wait only
 // when every supplied component agrees with one supported definition.
 const supplied=[r.id,r.name,r.displayName].map(v=>v===undefined||v===null||v===''?null:v);
 return supplied.some(v=>v===null)&&[...METHODS].some(([key,[,label]])=>{
  const split=key.indexOf(':'),expected=[key.slice(0,split),key.slice(split+1),label];
  return supplied.every((v,i)=>v===null||v===expected[i]);
 });
}
// A transport/deadline failure is different from a parsed contradictory result.
// This marker permits waiting, never a reveal. Only normalizeUfcResult can prove
// a winner. Cached payloads must not already contradict this exact occurrence.
const occurrence=g=>JSON.stringify([g?.startsAt??null,g?.cardStartsAt??null]);
function recoveryCacheCompatible(raw,game){
 if(raw===undefined||raw===null)return true;
 if(String(raw.event?.id)!==game.eventId)return false;
 const rows=Object.values(raw.cards||{}).flatMap(c=>Array.isArray(c?.competitions)?c.competitions:[]).filter(c=>String(c.id)===game.competitionId);
 if(rows.length!==1)return false;
 const c=rows[0],type=c.status?.type,competitors=c.competitors;
 if(competitors?.length!==2||!game.teams.every(t=>competitors.filter(x=>String(x.id)===t.id&&String(x.athlete?.id)===t.id).length===1))return false;
 if(['pre','in'].includes(type?.state)&&type.completed!==true&&resultAbsent(c.status?.result)&&competitors.every(t=>t.winner!==true))return true;
 if(type?.name!=='STATUS_FINAL'||type.state!=='post'||type.completed!==true||!game.teams.every(t=>competitors.find(x=>String(x.id)===t.id).winner===t.winner))return false;
 const r=c.status.result;if(r===undefined||r===null)return true;
 if(typeof r!=='object'||Array.isArray(r))return false;
 const supplied=[r.id,r.name,r.displayName].map(v=>v===undefined||v===null||v===''?null:v);
 return [...METHODS].some(([key,[,label]])=>{const split=key.indexOf(':'),expected=[key.slice(0,split),key.slice(split+1),label];return supplied.every((v,i)=>v===null||v===expected[i]);});
}
export function ufcResultRecovery(resource,game,{now=Date.now()}={}){
 const identity=ufcBoutIdentity(game),source=Date.parse(game?.scoreboardFetchedAt||''),checkedAt=resource?.failureObservedAt??resource?.attemptedMs;
 if(!identity||game.status!=='final'||game.completionConfirmed!==true||game.scoreboardStale||game.teams.filter(t=>t.winner===true).length!==1||game.teams.filter(t=>t.winner===false).length!==1||!Number.isFinite(source)||source>now||now-source>UFC_RESULT_SOURCE_MAX_AGE_MS)return null;
 if(!resource?.error||!['transient','deferred'].includes(resource.failureKind)||!Number.isFinite(checkedAt)||checkedAt>now||now-checkedAt>UFC_RESULT_SOURCE_MAX_AGE_MS||!recoveryCacheCompatible(resource.data,game))return null;
 return {identity,occurrence:occurrence(game),participants:game.teams.map(t=>t.id),winnerId:game.teams.find(t=>t.winner===true).id,scoreboardFetchedAt:game.scoreboardFetchedAt,checkedAt:new Date(checkedAt).toISOString(),kind:resource.failureKind};
}
function recoveryFor(game){
 const r=game?.ufcResultRecovery;
 return r&&ufcBoutIdentity(game)&&['transient','deferred'].includes(r.kind)&&r.identity===ufcBoutIdentity(game)&&r.occurrence===occurrence(game)&&JSON.stringify(r.participants)===JSON.stringify(game.teams.map(t=>t.id))&&r.scoreboardFetchedAt===game.scoreboardFetchedAt&&game.teams.filter(t=>t.winner===true).length===1&&game.teams.filter(t=>t.winner===false).length===1&&game.teams.some(t=>t.id===r.winnerId&&t.winner===true)?r:null;
}
export function ufcResultSignature(game){
 const r=game?.ufcResult;
 if(!r||r.identity!==ufcBoutIdentity(game)||game.status!=='final'||game.completionConfirmed!==true||![...METHODS.values()].some(([kind,method])=>kind===r.kind&&method===r.method)||!game.teams.some(t=>t.id===r.winnerId&&t.winner===true)||game.teams.filter(t=>t.winner===true).length!==1)return null;
 return JSON.stringify([r.identity,r.winnerId,r.kind,r.method,r.detail,r.finish]);
}
export function ufcWinnerIsCurrent(item,game){
 const signature=ufcResultSignature(game);
 if(!signature||item?.event?.resultSignature!==signature||ufcBoutIdentity(item.game)!==ufcBoutIdentity(game)||game.displayFrozen||game.scoreboardStale)return false;
 return item.game.teams.every(t=>{const current=game.teams.find(x=>x.id===t.id);return current&&['name','image','stanceImage','color'].every(k=>(t[k]??null)===(current[k]??null));});
}
export class UfcWinnerTracker{
 constructor(){this.previous=null;this.consumed=new Set();this.resumeAfter=new Map();this.pending=null;this.diagnostics=[];}
 // Local, bounded, delayed-view diagnostics only. Never retain names, winner,
 // method, scores, prices, source payloads or result signatures.
 record(stage,reason,game,now=Date.now()){
  const delay=Math.max(0,Math.min(120,game?.displayDelaySeconds||0))*1000;
  const age=value=>{const at=Date.parse(value||'');return Number.isFinite(at)?now-delay-at:null;};
  this.diagnostics.push({at:now,stage,reason,boutId:/^espn-UFC-\d+$/.test(game?.id||'')?game.id:null,sourceAgeMs:age(game?.scoreboardFetchedAt),resultAgeMs:age(game?.ufcResult?.fetchedAt),statsAgeMs:age(game?.statsFetchedAt),statsStale:Boolean(game?.statsStale)});
  if(this.diagnostics.length>64)this.diagnostics.splice(0,this.diagnostics.length-64);
 }
 consume(identity){if(identity)this.consumed.add(identity);if(this.consumed.size>512)this.consumed=new Set([...this.consumed].slice(-256));}
 cancelPending(){if(this.pending)this.consume(this.pending.identity);this.pending=null;}
 disarm(identity,source){
  if(identity&&Number.isFinite(source))this.resumeAfter.set(identity,Math.max(this.resumeAfter.get(identity)??-Infinity,source));
  if(this.resumeAfter.size>512)this.resumeAfter=new Map([...this.resumeAfter].slice(-256));
 }
 reset(){
  if(this.previous?.status==='inprogress')this.disarm(this.previous.identity,this.previous.source);
  this.cancelPending();this.previous=null;
 }
 observe(game,{now=Date.now(),fresh=true,enabled=true,viewKey='',allowPending=true}={}){
  const identity=ufcBoutIdentity(game),delay=Math.max(0,Math.min(120,game?.displayDelaySeconds||0))*1000;
  const source=Date.parse(game?.scoreboardFetchedAt||''),resultAt=Date.parse(game?.ufcResult?.fetchedAt||''),checkedAt=Date.parse(game?.ufcResultCheckedAt||'');
  // FightCenter result and scoreboard freshness are independent of the two
  // competitor statistics requests. Failed strike totals must not veto an
  // otherwise verified, continuously watched official result.
  if(game?.status==='inprogress'&&(!fresh||!enabled||game.displayFrozen||game.scoreboardStale))this.disarm(identity,source);
  const eligible=at=>Number.isFinite(at)&&now-delay>=at&&now-delay-at<=UFC_RESULT_SOURCE_MAX_AGE_MS;
  const safe=Boolean(identity&&fresh&&enabled&&!game.displayFrozen&&!game.scoreboardStale&&source>(this.resumeAfter.get(identity)??-Infinity)&&eligible(source));
  const before=this.previous,continuous=safe&&before?.safe&&before.identity===identity&&before.viewKey===viewKey&&now>=before.now&&now-before.now<=15000&&source>=before.source&&source-before.source<=UFC_RESULT_SOURCE_MAX_AGE_MS;
  const corners=JSON.stringify(game?.teams?.map(t=>t.id)),boutOccurrence=occurrence(game),recovery=recoveryFor(game),recoveryAt=Date.parse(recovery?.checkedAt||''),canRecover=Boolean(recovery&&eligible(recoveryAt)),winner=game?.teams?.filter(t=>t.winner===true),winnerId=winner?.length===1?winner[0].id:null;
  const signature=ufcResultSignature(game);
  const readyPending=Boolean(this.pending&&signature&&eligible(resultAt)&&resultAt>=this.pending.liveSource&&resultAt>this.pending.checkedAt);
  // A ready result may use the current view before it switches. A newer live
  // bout still ends the wait immediately if no verified result is ready.
  // One fixed deadline from the first hidden final, never from each retry.
  if(this.pending&&now<this.pending.until&&canRecover)this.pending.until=Math.max(this.pending.until,this.pending.startedAt+UFC_RESULT_RECOVERY_MS);
  if(this.pending&&(!continuous||(!allowPending&&!readyPending)||now>=this.pending.until||game?.status!=='final'||game.completionConfirmed!==true||identity!==this.pending.identity||corners!==this.pending.corners||boutOccurrence!==this.pending.occurrence||winnerId!==this.pending.winnerId)){
   this.record('grace',!continuous?'continuity-lost':!allowPending?'next-live':now>=this.pending.until?'expired':'identity-or-result-changed',game,now);this.cancelPending();
  }
  const events=[];
  const emit=()=>{this.record('trigger','verified',game,now);events.push({kind:'win',key:`ufc-winner:${identity}`,teamId:game.ufcResult.winnerId,resultSignature:signature,viewKey,observedAt:now,play:null,player:null});};
  if(identity&&game.status==='final'){
   if(!this.consumed.has(identity)&&this.pending){
    if(readyPending){emit();this.cancelPending();}
    else if((!game.ufcResultPending&&!canRecover)||game.ufcResult){this.record('grace','unusable-enrichment',game,now);this.cancelPending();}
   }else if(!this.consumed.has(identity)&&continuous&&before.status==='inprogress'&&now-before.liveSince>=3000&&source>before.source){
    if(signature&&eligible(resultAt)&&resultAt>=before.liveSourceSince)emit();
    else if(allowPending&&game.completionConfirmed===true&&winnerId&&!game.ufcResult&&before.occurrence===boutOccurrence&&before.corners===corners&&((game.ufcResultPending===true&&eligible(checkedAt))||canRecover)){
     this.pending={identity,corners,occurrence:boutOccurrence,winnerId,viewKey,liveSource:before.liveSourceSince,checkedAt:canRecover?recoveryAt:checkedAt,startedAt:now,until:now+(canRecover?UFC_RESULT_RECOVERY_MS:UFC_RESULT_GRACE_MS)};
     this.record('grace',canRecover?'recoverable-source-failure':'started',game,now);
    }
   }
   // Finals that were already visible, unseen, ambiguous or interrupted cannot
   // rearm. The single exception is the bounded hidden pending transition.
   if(!this.pending){
    if(!this.consumed.has(identity)&&!events.length)this.record('suppressed',!enabled?'disabled-or-unselected':!fresh?'view-or-feed-unavailable':game.displayFrozen?'delay-buffering':game.scoreboardStale?'scoreboard-stale':!eligible(source)?'source-ineligible':!continuous?'continuity-lost':before.status!=='inprogress'?'not-watched-live':now-before.liveSince<3000?'live-too-brief':source<=before.source?'source-not-advanced':signature?'result-source-ineligible':'result-unavailable',game,now);
    this.consume(identity);
   }
  }
  this.previous=identity?{identity,occurrence:boutOccurrence,corners,status:game.status,source,now,safe,viewKey,liveSince:continuous&&before.status==='inprogress'?before.liveSince:now,liveSourceSince:continuous&&before.status==='inprogress'?before.liveSourceSince:source}:null;
  return events;
 }
}
