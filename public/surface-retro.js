import {surfacePlay,surfacePlayContext} from '../lib/surface-retro.mjs';
import {surfaceBreak} from '../lib/surface-breaks.mjs';
const stamp=p=>typeof p?.sourceTimestamp==='number'&&Number.isFinite(p.sourceTimestamp)?p.sourceTimestamp:Date.parse(p?.sourceTimestamp||'');
const advances=(a,b)=>Number.isSafeInteger(a?.sourceSequence)&&Number.isSafeInteger(b?.sourceSequence)?b.sourceSequence>a.sourceSequence:Number.isFinite(stamp(a))&&Number.isFinite(stamp(b))&&stamp(b)>stamp(a);
const replayable=plan=>Boolean(plan&&!plan.play.scoringType&&!plan.play.scoringPlay&&!plan.play.footballCallScoring);
export const HOCKEY_REPLAY_BREATH_MS=700;
const hockeyLoop=plan=>Boolean(plan&&!plan.football&&replayable(plan)&&plan.kind!=='goal'&&plan.kind!=='shootout'&&(plan.kind!=='stoppage'||plan.goalieCover));
const footballLoop=plan=>Boolean(plan?.football&&replayable(plan)&&plan.kind!=='football-timeout'&&!plan.call?.signal&&!plan.call?.periodBreak&&!['extra-point','field-goal'].includes(plan.kind)&&!/^try-/.test(plan.call?.branch??''));
const footballBreak=g=>/HALFTIME|END_PERIOD|END_OF_PERIOD|SUSPENDED|DELAYED/i.test(g.scheduleStatus||'')||
 /^(?:halftime|end of (?:quarter|period|half)|suspended|delayed)/i.test(g.statusLabel||'');
const matches=(node,plan)=>node?.dataset.surfaceRetro===plan?.key&&node?.dataset.surfaceRetroSignature===plan?.signature;
// A replay wake runs the same render path as an ordinary poll: it never
// fetches, advances the feed, or bypasses the now-current display guards.
export class SurfacePlayPlayer{
 constructor({now=()=>performance.now(),wake=null,schedule=setTimeout,unschedule=clearTimeout}={}){
  this.now=now;this.wake=wake;this.schedule=schedule;this.unschedule=unschedule;
  this.seen=new Set();this.watermarks=new Map();this.last=null;this.node=null;this.active=null;this.timer=null;this.wakeAt=null;
 }
 clearWake(){if(this.timer!==null)this.unschedule(this.timer);this.timer=null;this.wakeAt=null;}
 at(time,now){
  if(!this.wake||this.wakeAt===time)return;
  this.clearWake();this.wakeAt=time;
  const timer=this.schedule(()=>{
   if(this.timer!==timer)return;
   this.timer=null;this.wakeAt=null;this.wake();
  },Math.max(1,Math.ceil(time-now)));
  this.timer=timer;
 }
 clearNode(){
  for(const c of ['surface-retro-running','surface-retro-holding','surface-retro-instant-replay'])this.node?.classList.remove(c);
 }
 cancel(){this.clearWake();this.clearNode();if(this.node?.hasAttribute?.('data-retained-player-scene'))this.node.remove();this.node=null;this.active=null;}
 stop(){this.cancel();this.last=null;}
 sync(root,g,{fresh=false,enabled=true,visible=true,reducedMotion=false,blocked=false,confirmedGoal=false,confirmedGoalPlayId=null}={}){
  const now=this.now(),context=surfacePlayContext(g),plays=g?.liveDetails?.plays??g?.plays??[],p=plays[0],plan=surfacePlay(g,{confirmedGoal,confirmedGoalPlayId}),previous=this.last,high=this.watermarks.get(context);
  const allowed=Boolean(context&&fresh&&enabled&&visible&&!reducedMotion&&!blocked&&!g?.statsStale&&!g?.scoreboardStale&&!g?.displayFrozen&&g?.status==='inprogress'&&(g.league!=='NHL'||!surfaceBreak(g)));
  const continuous=previous?.context===context&&previous.allowed&&now>=previous.at&&now-previous.at<=15000;
  const unseen=plan&&!this.seen.has(plan.key);
  // A score can be confirmed after its play first arrived. Permit the newly
  // confirmed latest goal once, not an old goal, retake, or cold-page replay.
  const goalUpgrade=plan?.kind==='goal'&&continuous&&p?.id===previous.play?.id&&!previous.confirmedGoal;
  // An exact queued score receipt comes from the separate confirmed-event
  // tracker. A newer puck drop must not advance the goal out of the animation.
  const pinnedGoal=plan?.kind==='goal'&&confirmedGoalPlayId!==null;
  const advance=pinnedGoal||goalUpgrade||continuous&&p?.id!==previous.play?.id&&advances(previous.play,p)&&(!high||advances(high,p));
  if(context){
   const seq=Number.isSafeInteger(p?.sourceSequence)?Math.max(high?.sourceSequence??p.sourceSequence,p.sourceSequence):high?.sourceSequence;
   const time=Number.isFinite(stamp(p))?Math.max(Number.isFinite(stamp(high))?stamp(high):stamp(p),stamp(p)):stamp(high);
   this.watermarks.set(context,{sourceSequence:seq,sourceTimestamp:Number.isFinite(time)?time:null});while(this.watermarks.size>64)this.watermarks.delete(this.watermarks.keys().next().value);
  }
  for(const q of plays)if(context&&q?.id)this.seen.add(JSON.stringify([context,String(q.id)]));while(this.seen.size>512)this.seen.delete(this.seen.values().next().value);
  if(plan?.kind==='goal'&&(!pinnedGoal||allowed&&advance&&unseen))this.seen.add(plan.key);
  this.last={context,at:now,play:p,allowed,confirmedGoal};
  const hockey=g?.league==='NHL',period=g?.period??null;
  const incoming=root?.querySelector?.('[data-surface-retro]:not([data-retained-player-scene])');
  const football=['NFL','NCAAF'].includes(g?.league);
  const onBreak=football?footballBreak(g):Boolean(surfaceBreak(g));
  const canPlay=allowed&&plan&&(plan.kind!=='kick'||Boolean(this.wake));
  const loop=Boolean(this.wake&&!onBreak&&(football?footballLoop(plan):hockeyLoop(plan)));
  const different=this.active?.key!==plan?.key||this.active?.signature!==plan?.signature;
  const current=this.active;
  // Keep an already-mounted player scene when a newer report has no player
  // animation. Don't carry it across periods, games, intermissions, or
  // an explicit retraction of that play.
  const revised=current?.loop&&plays.find(q=>String(q.id)===current.playId);
  const invalidated=revised&&(!replayable({play:revised})||revised.retracted||revised.cancelled||revised.overturned||revised.noPlay||
   (String(p?.id)===current.playId&&different)||
   (revised.revision??null)!==current.revision);
  const keep=Boolean(allowed&&(hockey||football)&&!onBreak&&current?.loop&&current.context===context&&current.period===period&&!invalidated);
  const start=Boolean(canPlay&&matches(incoming,plan)&&!(keep&&(hockey?plan.kind==='stoppage'&&!plan.goalieCover:plan.kind==='football-timeout'||plan.call?.signal&&!plan.call?.periodBreak&&!plan.play.footballCallScoring))&&(advance&&unseen||
   // On tune-in or after a non-animating update, use the latest eligible
   // player scene. Goals and shootouts still require a fresh confirmed play.
   loop&&(!previous?.play||previous.context!==context||!previous.allowed)&&(!high||!advances(p,high))));
  if(start&&different){
   this.cancel();
   this.active={key:plan.key,signature:plan.signature,started:now,duration:plan.duration,phase:null,loop,cycle:null,context,period,playId:plan.playId,revision:plan.play?.revision??null};
  }else if(!keep&&(!canPlay||different||current?.loop))this.cancel();
  if(!this.active)return;
  const active=this.active;
  let node=incoming,remounted=false;
  if(active.loop&&(!node||node.dataset.surfaceRetro!==active.key||node.dataset.surfaceRetroSignature!==active.signature)){
   const rink=root?.querySelector?.(football?'.football-field-plane':'.hockey-rink-plane');
   if(!rink||!this.node){this.cancel();return;}
   node=this.node;
   if(node.parentNode!==rink){node.setAttribute('data-retained-player-scene','');rink.append(node);remounted=true;}
  }
  if(!node||node.dataset.surfaceRetro!==active.key||node.dataset.surfaceRetroSignature!==active.signature){this.cancel();return;}
  if(active.loop){
   const interval=active.duration+HOCKEY_REPLAY_BREATH_MS;
   const cycle=Math.max(0,Math.floor((now-active.started)/interval));
   const cycleStart=active.started+cycle*interval;
   this.at(cycleStart+interval,now);
   if(node!==this.node||cycle!==active.cycle||remounted){
    this.clearNode();
    if(this.node!==node&&this.node?.hasAttribute?.('data-retained-player-scene'))this.node.remove();
    this.node=node;active.cycle=cycle;active.phase=cycle?'replay':'initial';
    node.style.setProperty('--surface-retro-elapsed',`-${Math.round(Math.min(active.duration,now-cycleStart))}ms`);
    if(cycle){node.getBoundingClientRect?.();node.classList.add('surface-retro-instant-replay');}
    node.classList.add('surface-retro-running');
   }
   return;
  }
  const initialEnd=active.started+active.duration;
  const phase=now<initialEnd?'initial':'hold';
  if(phase==='hold'&&!plan.football){this.cancel();return;}
  if(!plan.football&&phase==='initial')this.at(initialEnd,now);
  if(node!==this.node||phase!==active.phase){
   this.clearNode();
   this.node=node;active.phase=phase;
   if(phase==='hold')node.classList.add('surface-retro-holding');
   else{
    node.style.setProperty('--surface-retro-elapsed',`-${Math.round(now-active.started)}ms`);
   node.classList.add('surface-retro-running');
   }
  }
 }
}
