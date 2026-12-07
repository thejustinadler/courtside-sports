import {scoreboardIsStale} from './display-data.mjs';
import {surfaceBreak} from './surface-breaks.mjs';
import {verifiedHatTrick,hatTrickKey} from './hat-trick.mjs';
import {teamFinalIdentity,verifiedTeamFinal,marchMadnessUpset} from './team-final.mjs';
import {UfcWinnerTracker,ufcWinnerIsCurrent} from './ufc-winner.mjs';
const invalidHockeyGoal=p=>Boolean(p?.noPlay||p?.retracted||p?.cancelled||p?.overturned||p?.surfaceSketchInvalidReason==='invalid-source'||p?.shootoutPhase||/shootout/i.test(String(p?.type?.text??p?.type??''))||/\b(no[ -](?:play|goal)|nullified|overturned|reversed|disallowed|rescinded)\b/i.test(p?.text||''));
const scoreTakeoverKind=game=>game?.league==='NHL'?'goal':['NFL','NCAAF'].includes(game?.league)?'touchdown':null;
const teamFinalSport=game=>['NFL','NCAAF','NHL','NBA','NCAAB'].includes(game?.league);
// The NFL can finish tied. A level NHL/shootout score is not a confirmed tie.
const officialTie=game=>game.league==='NFL'&&game.completionConfirmed===true&&game.teams.length===2&&game.teams.every(t=>t.winner!==true&&Number.isSafeInteger(t.score)&&t.score>=0)&&game.teams[0].score===game.teams[1].score;
export const TEAM_FINAL_CONFIRMATION_MS=30000;
// Newly observed, confirmed source events only. No load/navigation replay.
// DOM-free so corrections, stale recovery and asynchronous feeds can be tested.
export class LiveEventTracker {
  constructor({maxGapMs=90000,maxEventsPerObservation=1}={}) {
    this.ufcWinner=new UfcWinnerTracker();this.maxGapMs=maxGapMs;this.maxEventsPerObservation=Math.max(1,Math.min(16,maxEventsPerObservation));this.previous=null;this.seen=new Set();this.completed=new Set();this.pendingTeamFinal=null;this.hatTricks=new Set();this.pending=new Map();this.credits=new Map();this.celebratedScores=new Map();
  }
  reset() {this.discardTeamFinal();this.ufcWinner.reset();this.previous=null;this.seen.clear();this.pending.clear();this.credits.clear();}
  discardTeamFinal() {
    if(this.pendingTeamFinal)this.completed.add(this.pendingTeamFinal.key);
    this.pendingTeamFinal=null;
  }
  shouldHoldTeamFinal(game,{now=Date.now(),fresh=false,enabled=true,viewKey=''}={}) {
    if(!teamFinalSport(game)||game.status!=='final'||!fresh||!enabled||this.completed.has(`${game.id}:final`))return false;
    const identity=teamFinalIdentity(game);
    if(!identity||officialTie(game))return false;
    const prior=this.previous,pending=this.pendingTeamFinal;
    if(pending)return pending.identity===identity&&pending.viewKey===viewKey&&now>=pending.firstFinal&&now-pending.firstFinal<TEAM_FINAL_CONFIRMATION_MS;
    return Boolean(prior?.status==='inprogress'&&prior.finalFresh&&prior.enabled&&prior.finalIdentity===identity&&prior.viewKey===viewKey&&now>=prior.now&&now-prior.now<=this.maxGapMs);
  }
  observeTeamFinal(game,{now,fresh,enabled,viewKey}){
    const hold=this.shouldHoldTeamFinal(game,{now,fresh,enabled,viewKey});
    if(!hold)this.discardTeamFinal();
    if(!teamFinalSport(game)||game.status!=='final')return null;
    const key=`${game.id}:final`;
    if(this.completed.has(key))return null;
    // Cold loads, view changes and scoreboard outages consume the final silently.
    if(!hold){this.completed.add(key);return null;}
    this.pendingTeamFinal??={identity:teamFinalIdentity(game),viewKey,key,firstFinal:now};
    const team=verifiedTeamFinal(game);
    if(!team)return null;
    this.discardTeamFinal();
    return {kind:'win',key,teamId:team.id,play:null,player:null,viewKey};
  }
  observe(game,{now=Date.now(),fresh=true,finalFresh=fresh,enabled=true,scoreEnabled=enabled,viewKey=''}={}) {
    if(!game){this.reset();return [];}
    if(game.league==='UFC'){this.discardTeamFinal();this.previous=null;return this.ufcWinner.observe(game,{now,fresh,enabled,viewKey});}
    this.ufcWinner.reset();
    const visiblePlays=game.liveDetails?.plays||game.plays||[];
    const delay=Math.max(0,Math.min(120,Number(game.displayDelaySeconds)||0))*1000;
    const freshGoals=nhlScoringProof(game).filter(p=>{
      const age=now-delay-proofTime(p);return Number.isFinite(age)&&age>=0&&age<this.maxGapMs;
    });
    const freshGoalById=new Map(freshGoals.map(p=>[p.id,p]));
    const seenVisible=new Set(visiblePlays.map(p=>p.id));
    const plays=[...visiblePlays,...freshGoals.filter(p=>!seenVisible.has(p.id))];
    const scores=Object.fromEntries(game.teams.map(t=>[t.id,t.score]));
    const previous=this.previous,continuous=previous&&previous.id===game.id&&previous.fresh&&fresh&&now-previous.now<=this.maxGapMs&&now>=previous.now;
    const ids=new Set(visiblePlays.map(p=>p.id).filter(Boolean)),overlap=previous&&[...ids].some(id=>previous.ids.has(id));
    if(previous?.id!==game.id)this.seen.clear();
    const sameScoreView=game.league!=='NHL'||previous?.viewKey===viewKey;
    if(!continuous||!scoreEnabled||!sameScoreView){this.pending.clear();this.credits.clear();}
    const events=[];
    const scoringKind=scoreTakeoverKind(game);
    if(continuous&&scoreEnabled&&sameScoreView&&previous.status==='inprogress'&&game.status!=='scheduled') {
      if(scoringKind){
        // Scoreboard and commentary can advance on different 30s polls. Briefly
        // match their independently reported updates, never infer event type from
        // score difference. Drops/corrections cancel any unconsumed score credit.
        for(const id of Object.keys(scores)) {
          if(Number.isFinite(scores[id])&&Number.isFinite(previous.highScores[id])&&scores[id]>previous.highScores[id]){
            const existing=this.credits.get(id);
            this.credits.set(id,{at:existing?.at??now,baseline:existing?.baseline??previous.highScores[id],score:scores[id]});
          }
          if(scores[id]<previous.scores[id])this.credits.delete(id);
        }
        for(const p of plays)if((overlap&&seenVisible.has(p.id)||matchingGoalProof(p,freshGoalById.get(p.id))||p.nflLedgerProof===true&&game.league==='NFL'&&this.maxEventsPerObservation>1&&Number.isFinite(proofTime(p))&&now-(Number(game.displayDelaySeconds)||0)*1000-proofTime(p)>=0&&now-(Number(game.displayDelaySeconds)||0)*1000-proofTime(p)<this.maxGapMs)&&p.id&&!previous.ids.has(p.id)&&!this.seen.has(p.id)&&p.scoringType===scoringKind&&!(scoringKind==='goal'&&invalidHockeyGoal(p))&&p.teamId)this.pending.set(p.id,{play:p,at:now});
        for(const [id,candidate]of this.pending) {
          const current=plays.find(p=>p.id===id);
          if(now-candidate.at>this.maxGapMs||!current||current.scoringType!==candidate.play.scoringType||current.teamId!==candidate.play.teamId||game.league==='NHL'&&invalidHockeyGoal(current))this.pending.delete(id);
        }
        for(const [id,credit]of this.credits)if(now-credit.at>this.maxGapMs)this.credits.delete(id);
        // All-NFL alerts may drain multiple newly confirmed milestones from one
        // observed interval. Sort only explicit score milestones; opaque IDs and
        // array order never establish multiple historical touchdown chronology.
        const ordered=this.maxEventsPerObservation>1?[...plays].sort((a,b)=>(a.scoreAfter??Infinity)-(b.scoreAfter??Infinity)):plays;
        for(let emitted=0;emitted<this.maxEventsPerObservation;emitted++){
          const scoring=ordered.find(p=>{
            const credit=this.credits.get(p.teamId),milestone=Number.isFinite(p.scoreAfter)?p.scoreAfter:credit?.score,last=this.celebratedScores.get(`${game.id}:${p.teamId}`)??-1;
            // Minimum rise validates an explicitly named event; it never identifies
            // the event. PAT/field-goal credits cannot fund a touchdown animation.
            const minimum=p.scoringType==='touchdown'?6:1;
            return this.pending.has(p.id)&&credit&&credit.score-credit.baseline>=minimum&&scores[p.teamId]>=credit.score&&milestone<=scores[p.teamId]&&milestone>credit.baseline&&(!Number.isFinite(p.scoreAfter)||milestone-credit.baseline>=minimum)&&milestone>last;
          });
          if(scoring){
            events.push({kind:scoring.scoringType,key:`${game.id}:${scoring.id}`,teamId:scoring.teamId,play:scoring,player:scoring.participants?.find(p=>p.id===scoring.scorerId)||game.liveDetails?.players?.find(p=>p.id===scoring.scorerId)||null});
            this.celebratedScores.set(`${game.id}:${scoring.teamId}`,Number.isFinite(scoring.scoreAfter)?scoring.scoreAfter:this.credits.get(scoring.teamId).score);
            if(this.celebratedScores.size>512)this.celebratedScores=new Map([...this.celebratedScores].slice(-256));
            if(this.maxEventsPerObservation>1&&Number.isFinite(scoring.scoreAfter)){
              // Only a further explicit milestone can spend the remaining rise.
              this.credits.get(scoring.teamId).baseline=scoring.scoreAfter;
              this.pending.delete(scoring.id);
            }else{
              this.credits.delete(scoring.teamId);
              for(const [id,candidate]of this.pending)if(candidate.play.teamId===scoring.teamId)this.pending.delete(id);
            }
          }else break;
        }
      }
      if(enabled&&!teamFinalSport(game)&&game.status==='final'){
        const winner=game.liveDetails?.winnerTeamId,key=`${game.id}:final`;
        if(winner&&game.teams.some(t=>t.id===winner)&&!this.completed.has(key))events.push({kind:'win',key,teamId:winner,play:null,player:null});
      }
    }
    // A team win is after any confirmed same-poll score. It has its own
    // scoreboard freshness and bounded confirmation, not commentary age.
    const teamWin=this.observeTeamFinal(game,{now,fresh:finalFresh,enabled,viewKey});
    if(teamWin)events.push(teamWin);
    for(const event of events){
      const proof=verifiedHatTrick(event,game);if(proof&&continuous&&previous.enabled&&previous.viewKey===viewKey&&!this.hatTricks.has(proof.key)){event.hatTrick=proof;this.hatTricks.add(proof.key);}
    }
    // Consume already-achieved milestones even on cold load, stale recovery,
    // hidden view or disabled animations. They must never replay on navigation.
    for(const row of game.liveDetails?.nhlGoalLedger?.players||[])if(row.goals>=3&&row.credits?.length>=3){const key=hatTrickKey(game,row.scorerId);if(key)this.hatTricks.add(key);}
    if(this.hatTricks.size>512)this.hatTricks=new Set([...this.hatTricks].slice(-256));
    if(game.status==='final'&&!teamFinalSport(game))this.completed.add(`${game.id}:final`);
    if(this.completed.size>256)this.completed=new Set([...this.completed].slice(-128));
    for(const id of ids)this.seen.add(id);
    if(this.seen.size>512)this.seen=new Set([...this.seen].slice(-256));
    const highScores={...scores};
    if(previous?.id===game.id)for(const id of Object.keys(scores))if(Number.isFinite(previous.highScores[id]))highScores[id]=Number.isFinite(scores[id])?Math.max(scores[id],previous.highScores[id]):previous.highScores[id];
    this.previous={finalIdentity:teamFinalIdentity(game),viewKey,enabled,id:game.id,status:game.status,ids,now,fresh,finalFresh,scores,highScores};
    return events;
  }
}

// Revalidate both queued and currently visible overlays against the newest
// source. A correction cancels the old presentation; it is never replayed.
// Only production-normalized, exact source touchdown proof enters this bounded
// side list. Retaining it must not alter the displayed play-by-play window.
const proofTime=p=>Number.isFinite(p.sourceTimestamp)?p.sourceTimestamp:Date.parse(p.sourceTimestamp||"");
const allNflProof=game=>(game.liveDetails?.nflTouchdownLedger||[]).filter(p=>p.nflLedgerProof===true&&p.scoringType==='touchdown'&&p.id&&p.teamId).slice(0,24);
const matchingGoalProof=(play,proof)=>Boolean(proof&&play.id===proof.id&&play.scoringType==='goal'&&
  play.teamId===proof.teamId&&play.scoreAfter===proof.scoreAfter&&play.scorerId===proof.scorerId&&!invalidHockeyGoal(play));
function nhlScoringProof(game){
  if(game?.league!=='NHL'||!game.startsAt||game.displayFrozen||game.statsStale||game.scoreboardStale)return [];
  const ledger=game.liveDetails?.nhlGoalLedger;
  if(!ledger||!ledger.identity||ledger.identity!==teamFinalIdentity(game))return [];
  const teams=new Map((game.teams||[]).map(t=>[t.id,t.score]));
  return (game.liveDetails?.nhlScoringLedger||[]).slice(0,12).filter(p=>p.id&&p.scorerId&&p.scoringType==='goal'&&
    !invalidHockeyGoal(p)&&Number.isSafeInteger(p.scoreAfter)&&p.scoreAfter>0&&p.scoreAfter<=teams.get(p.teamId)&&
    ledger.players.some(row=>row.scorerId===p.scorerId&&row.teamId===p.teamId&&row.goals>0&&row.credits.length<=row.goals&&
      row.credits.filter(g=>g.playId===p.id&&g.scoreAfter===p.scoreAfter&&g.teamId===p.teamId).length===1));
}
const touchdownProofFor=(game,id)=>allNflProof(game).find(p=>p.id===id);
const identity=player=>player?JSON.stringify([player.id??null,player.name??null,player.image??null,player.teamId??null,player.role??null]):null;
const participants=play=>(play?.participants||[]).map(identity).sort();
export function celebrationIsCurrent(item,game){
  const event=item?.event,original=item?.game;
  if(!event||!original||!game||original.id!==game.id||original.league!==game.league)return false;
  const team=game.teams?.find(t=>t.id===event.teamId);
  if(!team)return false;
  if(game.league==='UFC')return event.kind==='win'&&ufcWinnerIsCurrent(item,game);
  if(event.kind==='win'){
    if(game.status!=='final')return false;
    if(teamFinalSport(game)){
      if(verifiedTeamFinal(game)?.id!==event.teamId||teamFinalIdentity(game)!==teamFinalIdentity(original))return false;
    }else if(game.liveDetails?.winnerTeamId!==event.teamId)return false;
    if(event.marchMadnessUpset&&JSON.stringify(marchMadnessUpset(game))!==JSON.stringify(event.marchMadnessUpset))return false;
    // Final result panels now contain winner art, the source result description,
    // finish round/time and final scores. A correction to any displayed result
    // must dismiss the old panel rather than retain a misleading winner card.
    const originalTeam=original.teams?.find(t=>t.id===event.teamId);
    if(!originalTeam)return false;
    if(JSON.stringify(team.celebrationPalette)!==JSON.stringify(originalTeam.celebrationPalette))return false;
    for(const key of ['name','image','logo','color','code'])if((team[key]??null)!==(originalTeam[key]??null))return false;
    for(const key of ['detail','period','clock','clockKind'])if((game[key]??null)!==(original[key]??null))return false;
    for(const before of original.teams||[]){const current=game.teams?.find(t=>t.id===before.id);if(!current||current.name!==before.name)return false;if(game.league!=='UFC'&&current.score!==before.score)return false;}
    return true;
  }
  const scoringKind=scoreTakeoverKind(game);
  if(!scoringKind||event.kind!==scoringKind||!event.play?.id||!['inprogress','final'].includes(game.status))return false;
  const before=event.play,current=(game.liveDetails?.plays||game.plays||[]).find(p=>p.id===before.id)||(item.allNfl?touchdownProofFor(game,before.id):game.league==='NHL'?nhlScoringProof(game).find(p=>p.id===before.id):null);
  if(!current||current.scoringType!==event.kind||current.teamId!==event.teamId||game.league==='NHL'&&invalidHockeyGoal(current))return false;
  // ESPN may append an independently verified conversion to the same NFL
  // touchdown record after the takeover has started. Keep the same takeover
  // only when the TD portion, owner, time and allowed score delta are identical.
  const proof=current.footballTry;
  const appendedTry=game.league==='NFL'&&event.kind==='touchdown'&&!before.footballTry&&
    proof?.source==='espn-attached'&&proof.attachedToTouchdown===true&&proof.playId===current.id&&
    proof.teamId===event.teamId&&proof.gameId===game.id&&proof.startsAt===game.startsAt&&
    ['good','failed'].includes(proof.outcome)&&current.time===before.time&&
    typeof current.text==='string'&&typeof before.text==='string'&&
    current.text.split(/\bTWO[- ]POINT CONVERSION ATTEMPT[.]/i)[0].trim()===before.text.trim()&&
    Number.isFinite(current.scoreAfter)&&Number.isFinite(before.scoreAfter)&&
    current.scoreAfter-before.scoreAfter===(proof.outcome==='good'?2:0);
  for(const key of appendedTry?['type','scorerId']:['type','text','revision','revisionTimestamp','scorerId','scoreAfter'])
    if((current[key]??null)!==(before[key]??null))return false;
  if(JSON.stringify(participants(current))!==JSON.stringify(participants(before)))return false;
  const currentPlayer=current.participants?.find(p=>p.id===current.scorerId)||game.liveDetails?.players?.find(p=>p.id===current.scorerId)||null;
  if(identity(currentPlayer)!==identity(event.player))return false;
  const milestone=Number.isFinite(before.scoreAfter)?before.scoreAfter:original.teams?.find(t=>t.id===event.teamId)?.score;
  return Number.isFinite(milestone)&&Number.isFinite(team.score)&&team.score>=milestone;
}

// One independent source-event baseline per NFL game. Consume only the TV's
// delayed snapshots, never a raw scoreboard/alert side channel.
export class AllNflTouchdownTracker {
  constructor(){this.trackers=new Map();}
  reset(){for(const tracker of this.trackers.values()){if(tracker.previous)tracker.previous.fresh=false;tracker.pending.clear();tracker.credits.clear();}}
  observe(feed,{enabled=false,fresh=true,visible=true,now=Date.now()}={}){
    if(!enabled||!visible||!fresh||feed?.stale){this.reset();return [];}
    const games=(feed?.games||[]).filter(g=>g?.league==='NFL'&&!g.sample&&typeof g.id==='string'&&(g.status==='inprogress'||g.status==='final'&&this.trackers.has(g.id))).slice(0,32);
    const present=new Set(games.map(g=>g.id));
    for(const [id,tracker] of this.trackers)if(!present.has(id)){if(tracker.previous)tracker.previous.fresh=false;tracker.pending.clear();tracker.credits.clear();}
    const events=[];
    for(const game of games){
      let tracker=this.trackers.get(game.id);if(!tracker){tracker=new LiveEventTracker({maxEventsPerObservation:16});this.trackers.set(game.id,tracker);}
      const delay=Math.max(0,Math.min(120,Number(game.displayDelaySeconds)||0))*1000;
      const statsAge=now-delay-Date.parse(game.statsFetchedAt||''),boardAge=now-delay-Date.parse(game.scoreboardFetchedAt||'');
      const current=!game.displayFrozen&&!game.statsStale&&!game.scoreboardStale&&Number.isFinite(statsAge)&&statsAge>=0&&statsAge<90000&&Number.isFinite(boardAge)&&boardAge>=0&&boardAge<90000;
      const visiblePlays=game.liveDetails?.plays||game.plays||[],ledger=allNflProof(game).filter(p=>{const age=now-delay-proofTime(p);return Number.isFinite(age)&&age>=0&&age<90000;});
      // Keep the visible row for artwork and corrected details, but do not
      // throw away independent touchdown proof just because that ID is visible.
      // A fully replaced play window otherwise has neither overlap nor proof.
      const ledgerById=new Map(ledger.map(p=>[p.id,p]));
      const visibleIds=new Set(visiblePlays.map(p=>p.id));
      const verifiedVisible=ledger.length?visiblePlays.map(play=>{
        const proof=ledgerById.get(play.id);
        return proof&&play.scoringType==='touchdown'&&proof.teamId===play.teamId&&proof.scoreAfter===play.scoreAfter?
          {...play,nflLedgerProof:true,sourceTimestamp:proof.sourceTimestamp}:play;
      }):visiblePlays;
      const evidence=ledger.length?{...game,liveDetails:{...game.liveDetails,plays:[...verifiedVisible,...ledger.filter(p=>!visibleIds.has(p.id))]}}:game;
      for(const event of tracker.observe(evidence,{now,fresh:current,enabled:current}))if(event.kind==='touchdown')events.push({event,game});
    }
    while(this.trackers.size>64)this.trackers.delete(this.trackers.keys().next().value);
    return events;
  }
}

// Track delayed college results independently of the featured game. An
// observed live frame, not just a final score, arms a win.
export const MARCH_MADNESS_EVENT_MAX_AGE_MS=150000;
export class MarchMadnessTracker {
  constructor(){this.pending=new Map();this.completed=new Set();this.delay=null;}
  reset(){this.pending.clear();}
  observe(feed,{enabled=false,fresh=true,visible=true,delaySeconds=10,now=Date.now()}={}){
    if(this.delay!==delaySeconds){this.reset();this.delay=delaySeconds;}
    if(!enabled||!visible||!fresh||feed?.stale){this.reset();return [];}
    const observations=new Map();
    for(const game of feed?.games||[]){
      if(game?.league!=='NCAAB'||game.sample||!['inprogress','final'].includes(game.status))continue;
      const id=teamFinalIdentity(game);
      if(!id)continue;
      observations.set(id,observations.has(id)?null:game);
    }
    for(const id of this.pending.keys())if(!observations.get(id))this.pending.delete(id);
    const events=[];
    for(const [id,game] of observations){
      if(!game||game.displayFrozen||game.displayBuffering||game.selectedSnapshot||scoreboardIsStale(game,feed,now)){this.pending.delete(id);continue;}
      if(this.completed.has(id))continue;
      const prior=this.pending.get(id);
      if(game.status==='inprogress'){this.pending.set(id,{seenLiveAt:now,firstFinalAt:null});continue;}
      if(!prior||now<prior.seenLiveAt||now-prior.seenLiveAt>90000){
        this.pending.delete(id);this.completed.add(id);continue;
      }
      prior.firstFinalAt??=now;
      if(now-prior.firstFinalAt>=TEAM_FINAL_CONFIRMATION_MS){this.pending.delete(id);this.completed.add(id);continue;}
      const winner=verifiedTeamFinal(game);
      if(!winner)continue;
      this.pending.delete(id);this.completed.add(id);
      events.push({game,event:{kind:'win',key:game.id+':final',teamId:winner.id,play:null,player:null,observedAt:now,marchMadnessUpset:marchMadnessUpset(game)}});
    }
    while(this.completed.size>512)this.completed.delete(this.completed.values().next().value);
    return events;
  }
}

// Only a completed takeover in this view can earn this hold. A goal in a
// feed snapshot alone never launches it, including on reload.
export function hockeyGoalCheerTeam(item,game,{viewKey,fresh,allowed}={}){
 if(!item||!fresh||!allowed||item.viewKey!==viewKey||game?.league!=='NHL'||game.status!=='inprogress'||
    game.startsAt!==item.game?.startsAt||game.displayFrozen||game.statsStale||game.scoreboardStale||surfaceBreak(game)||
    item.event?.kind!=='goal'||!item.event.play?.id||
    (game.liveDetails?.plays??game.plays??[])[0]?.id!==item.event.play.id||!celebrationIsCurrent(item,game))return null;
 return game.teams.find(t=>t.id===item.event.teamId)??null;
}
