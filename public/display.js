import {boxingPreviewPortraitSources,boxingPreviewRecord,featuredBoxingStanding,featuredBoxingPortrait,upcomingBoxingIdentity} from '/boxing-view.mjs';
import {standbySpotlight,standbyHeader,standbyArena,StandbyRotation} from '/standby.mjs';
import {renderSyncWait} from '/sync-wait.mjs';
import {MountedFootballBeat,touchdownLeadPlan,touchdownHoldPlan,attachedFootballTry,tryBeatPlan} from '/football-score-beats.mjs';
import {renderFootballScoreBeat} from '/football-score-render.mjs';
import {renderFootballPlayer} from '/football-sprites.mjs';
import {SurfacePlayPlayer} from '/surface-retro.js';
import {surfacePlay} from '/surface-retro.mjs';
import {renderHockeyGoalCheer} from '/hockey-sprites.mjs';
import {FootballKickPlayer} from '/football-retro.js';
import {renderFootballTimeouts} from '/football-timeouts.mjs';
import {renderLiveTeamPregame} from '/team-pregame-header.mjs';
import {HatTrickSurfacePlayer} from '/hat-trick-player.js';
import {TeamFinalSurfacePlayer} from '/team-final-player.js';
import {NflFieldHolder} from '/field-status.mjs';
import {UFC_RESULT_SOURCE_MAX_AGE_MS} from '/ufc-winner.mjs';
import {prepareUfcPortraitHeat} from '/ufc-portrait-heat.mjs';
import {countryFlag,verifiedCountryLabel} from '/country-flags.mjs';
import {renderLiveUfcAnalystBadges,renderPreviewFavoriteBadge,stampNewAnalystBadges} from '/analyst-picks.mjs';
import {PreviewBackground} from '/preview-background.js';
import {UfcPreviewImages,BoxingPreviewImages,patchUfcMetadata,prepareUfcPortraits,patchUfcLivePanel} from '/ufc-dom.js';
import {SurfaceBreakPlayer,PostgameSkaterPlayer} from '/surface-break.js';
import {StatRotation} from '/stat-rotation.js';
import {validPositionSeasonLeaders} from '/team-season-leaders.mjs';
import {StatsCardClock,renderCompactContentCard,renderEmptyStatsCard,chooseFantasyMatchup,renderFantasyMatchup} from '/playlist-view.js';
import {UfcStrikeTracker} from '/ufc-strike-tracker.mjs';
import {CELEBRATION_DURATION_MS} from '/celebration-view.mjs';
import {displayOdds,scrollMarketSelection,scrollMarketOdds,renderFeaturedMoneyline,renderLiveUfcPreFightMoneyline,renderLiveMarketSlot,renderLiveMarketSource,syncLiveMarketSlots} from '/odds-ui.mjs';
import {GameRotation,manualIds,scoringPriority,gateScheduledCardBout,nextScheduledBoxingPreview} from '/rotation.mjs';
import {selectGame} from '/model.mjs';
import {renderLivePanel,renderCelebration,renderMatchupPreview,featuredGameClock,featuredGameDetail,featuredPeriodLabel} from '/live-view.mjs';
import {LiveEventTracker,AllNflTouchdownTracker,MarchMadnessTracker,MARCH_MADNESS_EVENT_MAX_AGE_MS,celebrationIsCurrent,hockeyGoalCheerTeam} from '/live-events.mjs';
import {DisplayUpdateTracker,gameScrollRows,scoreboardIsStale} from '/display-data.mjs';
import {teamMark,teamIdentity,leagueMark,matchupLeagueMark,installImageFallbacks,renderTeamStanding,renderLiveTeamName,renderPreviewTeamName,fitLiveTeamNames,venueLabel} from '/team-ui.js';
import {broadcastBadges} from '/broadcast-ui.js';
import {formatStart,formatUfcSegmentStart,formatScrollStart,scheduleWindow} from '/schedule.mjs';
import {RailTicker,tickerDelta} from '/rail-ticker.js';
import {getPlayReplay} from '/play-replay.mjs';
import {startSurfaceReplay,REPLAY_DURATION_MS} from '/play-replay.js';
installImageFallbacks();
const $=s=>document.querySelector(s);
const tvProfile=new URLSearchParams(location.search).get('layout')==='tv';
if(tvProfile){
document.body?.classList.add('tv-profile');
for(const href of ['/tv-header.css','/tv-profile.css']){
const link=document.createElement('link');link.rel='stylesheet';link.href=href;link.addEventListener('load',()=>fitLiveTeamNames(document));document.head.appendChild(link);
}
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let delaySettingsSignature=null,ufcDelaySettingsSignature=null,lastUfcLiveHtml='';
let state=null,failed=false,rotation=new URLSearchParams(location.search).get('rotate')||'none',lastSignature='';
const previewBackground=new PreviewBackground();
const standbyRotation=new StandbyRotation();
const ufcPreviewImages=new UfcPreviewImages(),boxingPreviewImages=new BoxingPreviewImages();
const seenAnalystStamps=new Set();
const teamFinalSurface=new TeamFinalSurfacePlayer();
const hatTrickSurface=new HatTrickSurfacePlayer({onFinish:()=>{scheduleCelebrations();render();}});
const footballKickPlayer=new FootballKickPlayer();const surfacePlayPlayer=new SurfacePlayPlayer({
wake:()=>render(),schedule:(callback,delay)=>setTimeout(callback,delay),unschedule:timer=>clearTimeout(timer)
});
const statRotation=new StatRotation(),surfaceBreakPlayer=new SurfaceBreakPlayer(),postgameSkaterPlayer=new PostgameSkaterPlayer();
let completedHockeyGoal=null,soloHockeyGoal=null;
function syncHockeyGoal(game,{fresh,allowed}){
const root=$('#support'),node=root.querySelector('.hockey-goal-cheer');
const team=hockeyGoalCheerTeam(completedHockeyGoal,game,{fresh,allowed,viewKey:finalViewKey()});
if(!team){completedHockeyGoal=null;node?.remove();root.classList.remove('hockey-goal-cheering');return;}
if(!node)root.querySelector('.hockey-rink-plane')?.insertAdjacentHTML('beforeend',renderHockeyGoalCheer(team.color));
root.classList.toggle('hockey-goal-cheering',Boolean(root.querySelector('.hockey-goal-cheer')));
}
function stopWhistle(){const support=$('#support');support.classList.remove('stoppage-motion','football-play-ready');}
const gameRotation=new GameRotation(),ufcStrikeTracker=new UfcStrikeTracker();
const menu=$('#displayMenu'),liveTracker=new LiveEventTracker(),allNflTracker=new AllNflTouchdownTracker(),marchMadnessTracker=new MarchMadnessTracker(),updateTracker=new DisplayUpdateTracker();
let celebrationTimer=null,celebrationGame=null,celebrationQueue=[],activeCelebration=null,stopReplay=()=>{},lastSupportSignature='',lastFeaturedHtml='',replaySurfaceGeneration=0;
let replayRunning=false,shownId=undefined,shownEntryId=null,shownGame=null,transitionTimer=null,transitionTarget=null,transitionReady=null;
let fantasyHtml=null,fantasyProvider=null;let contentTicker=null,ufcWinnerObservation=null,ufcPendingSnapshot=null;
function ufcPendingPresentation(game){
return game&&ufcPendingSnapshot&&liveTracker.ufcWinner.pending?.identity===ufcPendingSnapshot.identity&&game.id===ufcPendingSnapshot.game.id?{...ufcPendingSnapshot.game,displayFrozen:true,awaitingUfcResult:true}:game;
}
const statsCardClock=new StatsCardClock({groupSports:true,readableCards:true,keepLeaderboardPair:tvProfile}),nflFieldHolder=new NflFieldHolder();
const finalViewKey=()=>JSON.stringify([shownEntryId,state?.config.mode,manualIds(state?.config||{})]);
const previewPlaybackPaused=()=>Boolean(hatTrickSurface.active)||Boolean(teamFinalSurface.active)||document.hidden||menu.open||failed||replayRunning||Boolean(transitionTimer)||Boolean(activeCelebration)||Boolean(celebrationTimer)||celebrationQueue.length>0;
const leagueCardHtml=['',''],leagueCardKeys=[null,null];
function playbackDelayMs(game){
const seconds=game?.displayDelaySeconds;
return ['NFL','NHL','NCAAF','UFC','NBA','NCAAB'].includes(game?.league)&&game.status!=='scheduled'&&Number.isFinite(seconds)&&seconds>=0&&seconds<=120?seconds*1000:0;
}
const swapTransitionMs=tvProfile?150:250;
const swapTransitionOpacity=tvProfile?'0.72':'0';
function transitionOpacity(value){for(const id of ['featured','support'])$('#'+id).style.opacity=value;}
function selectedSnapshot(game,feed,config){
if(!game)return false;
if(config.mode==='redzone')return Boolean(feed.rotation?.entries?.some(e=>e.gameId===game.id));
return manualIds(config).some(id=>id===game.id||id===game.featuredForCard);
}
function teamFinalBoardFresh(game,feed,config=state?.config){
const eligible=game&&config&&(config.mode==='redzone'?game.league==='NFL':selectedSnapshot(game,feed,config));
return Boolean(eligible&&!game.displayFrozen&&!game.selectedSnapshot&&!failed&&!document.hidden&&!menu.open&&!scoreboardIsStale(game,feed));
}
function bufferingShell(feed,config){
const shells=Array.isArray(feed.delayBufferingGames)?feed.delayBufferingGames:[];
return shells.find(g=>g.id===config.selectedId)||shells[0]||null;
}
function retainLocalSnapshot(feed,config){
if(!shownGame||!feed.delayBufferingGames?.some(g=>g.id===shownGame.id)||feed.games.some(g=>g.id===shownGame.id))return feed;
const eligible=config.mode==='redzone'||selectedSnapshot(shownGame,feed,config);
if(!eligible)return feed;
const frozen={...shownGame,displayFrozen:true};
const entries=[...(feed.rotation?.entries||[]).filter(e=>e.gameId),{id:frozen.featuredForCard||frozen.id,gameId:frozen.id}];
return {...feed,games:[...feed.games,frozen],rotation:{...feed.rotation,entries},delayBuffering:false};
}
function displayGame(feed,config){
if(shownGame&&(shownGame.displayFrozen||feed.delayBuffering)&&!selectedSnapshot(shownGame,feed,config)){
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();replayRunning=false;clearCelebrations();liveTracker.reset();updateTracker.reset();ufcStrikeTracker.reset();
if(transitionTimer)clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionTarget=null;shownId=undefined;shownEntryId=null;shownGame=null;transitionOpacity('1');lastSignature='';lastSupportSignature='';lastFeaturedHtml='';
}
const latest=feed.games.find(g=>g.id===shownId);
const wasUnselectedPreview=shownGame?.status==='scheduled'&&config.mode!=='redzone'&&!selectedSnapshot(shownGame,feed,config);
const updated=wasUnselectedPreview&&latest?.status!=='scheduled'?null:latest;
ufcWinnerObservation=null;
if(updated?.league==='UFC'&&shownGame){
const selected=selectedSnapshot(updated,feed,config)||manualIds(config).includes(`ufc-card:${updated.eventId}`);
const nextLive=feed.games.some(g=>g.league==='UFC'&&g.eventId===updated.eventId&&g.id!==updated.id&&g.status==='inprogress');
const fresh=!failed&&!feed.stale&&!document.hidden&&!menu.open&&!scoreboardIsStale(updated,feed);
const events=liveTracker.ufcWinner.observe(updated,{fresh,enabled:config.showCelebrations!==false&&selected,viewKey:JSON.stringify([shownEntryId,config.mode,manualIds(config)]),allowPending:!nextLive});
ufcWinnerObservation={id:updated.id,events};
if(liveTracker.ufcWinner.pending&&!ufcPendingSnapshot&&shownGame.status==='inprogress'&&!shownGame.displayFrozen)ufcPendingSnapshot={identity:liveTracker.ufcWinner.pending.identity,game:structuredClone(shownGame)};
}else if(liveTracker.ufcWinner.pending)liveTracker.ufcWinner.reset();
if(!liveTracker.ufcWinner.pending)ufcPendingSnapshot=null;
const eventSignature=g=>g?JSON.stringify([g.status,g.teams?.map(t=>t.score),g.liveDetails?.latestPlayId||g.liveDetails?.plays?.[0]?.id,g.league==='UFC'?[g.period,g.stats]:null]):'';
const changed=Boolean(updated&&shownGame&&eventSignature(updated)!==eventSignature(shownGame));
const detailAge=Date.now()-playbackDelayMs(updated)-Date.parse(updated?.statsFetchedAt||'');
const holdUpdate=changed&&!shownGame?.displayFrozen&&!updated?.displayFrozen&&!failed&&!document.hidden&&!menu.open&&!updated.statsStale&&!scoreboardIsStale(updated,feed)&&detailAge>=0&&detailAge<90000&&(config.showPlays||config.showCelebrations);
const holdTeamFinal=liveTracker.shouldHoldTeamFinal(updated,{fresh:teamFinalBoardFresh(updated,feed,config)&&!shownGame?.displayFrozen,enabled:config.showCelebrations!==false,viewKey:finalViewKey()});
if((holdUpdate||holdTeamFinal||liveTracker.ufcWinner.pending||ufcWinnerObservation?.events.length)&&transitionTimer){clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionOpacity('1');}
if(updated&&shownGame?.status==='scheduled'&&updated.status!=='scheduled'){
if(transitionTimer)clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionTarget=null;transitionOpacity('1');
gameRotation.current=shownEntryId;gameRotation.since=Date.now();statRotation.reset();
}
if(updated)shownGame=updated;
teamFinalSurface.sync($('#support'),updated||shownGame,{fresh:!failed&&!feed.stale&&detailAge>=0&&detailAge<90000&&!scoreboardIsStale(updated||shownGame,feed),enabled:config.showPlays&&config.showCelebrations!==false,visible:!document.hidden&&!menu.open,viewKey:finalViewKey()});
const busy=Boolean(hatTrickSurface.active)||Boolean(teamFinalSurface.active)||holdUpdate||holdTeamFinal||Boolean(liveTracker.ufcWinner.pending)||Boolean(ufcWinnerObservation?.events.length)||replayRunning||Boolean(celebrationTimer)||Boolean(activeCelebration)||celebrationQueue.length>0;
const paused=document.hidden||menu.open||failed;
if(paused&&transitionTimer){
clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionTarget=null;gameRotation.current=shownEntryId;transitionOpacity('1');
}
const preview=shownGame?.status==='scheduled'&&config.mode!=='redzone';
statRotation.sync($('#support .stat-rotator'),{paused:previewPlaybackPaused()||busy,cycle:preview});
const previewComplete=shownGame?.league==='BOXING'&&shownEntryId===gameRotation.current?Date.now()-gameRotation.since>=18000:preview&&statRotation.key===shownGame?.id?
shownEntryId===gameRotation.current&&statRotation.completed:undefined;
const rotationFeed=gateScheduledCardBout(feed,config,shownGame,shownEntryId,{previewComplete});
const entry=gameRotation.choose(rotationFeed,config,{blocked:busy||Boolean(transitionTimer),paused,previewComplete:transitionReady?undefined:previewComplete});
let wanted=entry?.gameId?feed.games.find(g=>g.id===entry.gameId):null;
if(wanted?.league==='BOXING'&&entry?.id===`boxing-card:${wanted.eventId}`)wanted={...wanted,featuredForCard:entry.id,cardSelection:{id:entry.id,title:wanted.cardTitle}};
if(wanted?.league==='UFC'&&wanted.status==='scheduled'&&entry?.id===`ufc-card:${wanted.eventId}`&&wanted.featuredForCard!==entry.id)wanted={...wanted,featuredForCard:entry.id,cardSelection:{id:entry.id,title:wanted.cardTitle||'UFC fight card',mode:'remaining'}};
const key=wanted?.id||(feed.delayBuffering?'delay-buffering:'+String(bufferingShell(feed,config)?.id||'pending'):config.mode==='redzone'?'redzone-wait':'manual-empty');
if(shownId===key&&(transitionTimer||transitionReady)){
if(transitionTimer)clearTimeout(transitionTimer);
transitionTimer=null;transitionReady=null;transitionTarget=null;transitionOpacity('1');
}
if(shownId!==undefined&&shownId!==key){
if(busy||paused||entry?.hold)return ufcPendingPresentation(shownGame);
if(transitionTarget!==key&&transitionTimer){clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionOpacity('1');}
if(!reducedMotion()&&transitionReady!==key){
if(!transitionTimer){transitionTarget=key;transitionOpacity(swapTransitionOpacity);transitionTimer=setTimeout(()=>{transitionTimer=null;transitionReady=key;render();},swapTransitionMs);}
return shownGame;
}
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();replayRunning=false;clearCelebrations();liveTracker.reset();updateTracker.reset();lastSignature='';lastSupportSignature='';lastFeaturedHtml='';transitionReady=null;transitionTarget=null;transitionOpacity('1');statRotation.reset();
}
if(entry?.id!==shownEntryId){gameRotation.since=Date.now();statRotation.reset();}
else if(previewComplete&&!busy&&!paused&&!transitionTimer){
const picks=manualIds(config);
const waitForCard=shownGame?.league==='UFC'&&shownGame.status==='scheduled'&&!shownGame.cardSelection?.activeFlow&&config.mode!=='redzone'&&picks.length===1&&picks[0]===shownEntryId&&shownEntryId===`ufc-card:${shownGame.eventId}`&&wanted?.id===shownGame.id&&feed.games.filter(g=>g.league==='UFC'&&g.eventId===shownGame.eventId&&g.status==='scheduled').length>1;
if(!waitForCard)statRotation.reset();
}
shownEntryId=entry?.id||null;shownId=key;shownGame=wanted;return ufcPendingPresentation(wanted);
}
const rails=new Map([['around',{}]]);
let scrollSelectionCache=null;
const motionPreference=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
const reducedMotion=()=>Boolean(motionPreference?.matches);
Object.defineProperty(globalThis,'courtsideWinnerDiagnostics',{value:()=>JSON.parse(JSON.stringify(liveTracker.ufcWinner.diagnostics))});
const footballBeat=new MountedFootballBeat();
let completedTdBeat=null,lastFootballAdvance=null,footballCueTimer=null;
function clearFootballCue(){
clearTimeout(footballCueTimer);footballCueTimer=null;
footballBeat.stop();completedTdBeat=null;
$('#support .football-score-beat')?.remove();
}
function observeFootballBeatAdvance(game,fresh){
if(!game||!['NFL','NCAAF'].includes(game.league)||!fresh){lastFootballAdvance=null;return false;}
const p=(game.liveDetails?.plays??game.plays??[])[0];
const previous=lastFootballAdvance;
lastFootballAdvance={gameId:game.id,startsAt:game.startsAt,playId:p?.id,seq:p?.sourceSequence,at:Date.now()};
return Boolean(previous?.gameId===game.id&&previous.startsAt===game.startsAt&&Date.now()-previous.at<=15000&&
p?.id&&p.id!==previous.playId&&Number.isSafeInteger(p.sourceSequence)&&Number.isSafeInteger(previous.seq)&&p.sourceSequence>previous.seq);
}
function mountFootballCue(game,play,plan){
const root=$('#support'),svg=root.querySelector('.football-field-plane');
let node=root.querySelector('.football-score-beat');
if(!plan||!svg){node?.remove();footballBeat.stop();return 0;}
const view=finalViewKey(),now=performance.now();
const stays=footballBeat.active?.key===plan.key&&footballBeat.active?.viewKey===view;
if(node&&node.dataset.footballScoreBeat!==plan.key){node.remove();node=null;}
if(!node){
svg.insertAdjacentHTML('beforeend',renderFootballScoreBeat(plan,renderFootballPlayer));
node=svg.querySelector('.football-score-beat');
}
if(plan.kind==='touchdown-hold'){
clearTimeout(footballCueTimer);footballCueTimer=null;footballBeat.stop();
node?.classList.add('is-playing');
return 0;
}
const left=footballBeat.sync(plan,{mounted:node?.dataset.footballScoreBeat===plan.key,now,viewKey:view});
if(!left){node?.remove();return 0;}
if(!node.classList.contains('is-playing')){
node.style.setProperty('--fb-score-elapsed',`-${Math.round(plan.duration-left)}ms`);
node.classList.add('is-playing');
}
if(['two-point','extra-point'].includes(plan.kind)&&!stays){
clearTimeout(footballCueTimer);
footballCueTimer=setTimeout(()=>{footballCueTimer=null;if(footballBeat.active?.key===plan.key){footballBeat.stop();$('#support .football-score-beat')?.remove();}},left);
}
return left;
}
function clearCelebrations(){completedHockeyGoal=null;soloHockeyGoal=null;$('#support .hockey-goal-cheer')?.remove();$('#support').classList.remove('hockey-goal-cheering');clearFootballCue();hatTrickSurface.stop();teamFinalSurface.stop();for(const item of [...celebrationQueue,...(activeCelebration?[activeCelebration]:[])])if(item.game.league==='UFC')liveTracker.ufcWinner.record('presentation','cleared',item.game);clearTimeout(celebrationTimer);celebrationTimer=null;celebrationQueue=[];celebrationGame=null;activeCelebration=null;$('#celebration').hidden=true;$('#celebrationContent').innerHTML='';}
function validCelebration(candidate){
const current=state?.feed.games.find(g=>g.id===candidate.game.id),config=state?.config;
const reject=reason=>{if(candidate.game.league==='UFC')liveTracker.ufcWinner.record('presentation',reason,current||candidate.game);return false;};
if(current?.league==='UFC'&&(!(selectedSnapshot(current,state.feed,config)||manualIds(config).includes(`ufc-card:${current.eventId}`))||candidate.event.viewKey!==JSON.stringify([shownEntryId,config.mode,manualIds(config)])))return reject('selection-changed');
if(current?.league==='UFC'){
const observedAge=Date.now()-candidate.event.observedAt,resultAge=Date.now()-playbackDelayMs(current)-Date.parse(current.ufcResult?.fetchedAt||'');
if(!(observedAge>=0&&observedAge<=15000&&resultAge>=0&&resultAge<=UFC_RESULT_SOURCE_MAX_AGE_MS))return reject('result-or-queue-expired');
}
const age=Date.now()-playbackDelayMs(current)-Date.parse(current?.statsFetchedAt||'');
if(!current||current.displayFrozen||failed||state.feed.stale||document.hidden||menu.open||config.showCelebrations===false||scoreboardIsStale(current,state.feed))return reject('view-or-feed-unavailable');
const teamWin=candidate.event.kind==='win'&&['NHL','NFL','NCAAF','NBA','NCAAB'].includes(current.league);
if(candidate.marchMadness){
const eventAge=Date.now()-candidate.event.observedAt;
if(!teamWin||current.league!=='NCAAB'||config.marchMadness!==true||current.selectedSnapshot||!(eventAge>=0&&eventAge<=MARCH_MADNESS_EVENT_MAX_AGE_MS))return false;
return celebrationIsCurrent(candidate,current);
}
if(teamWin&&(!teamFinalBoardFresh(current,state.feed,config)||(candidate.event.viewKey!==undefined&&candidate.event.viewKey!==finalViewKey())))return false;
if(!teamWin&&current.league!=='UFC'&&(current.statsStale||!(age>=0&&age<90000)))return false;
if(!celebrationIsCurrent(candidate,current))return reject('result-or-artwork-changed');
return (candidate.allNfl?config.allNflTouchdownAlerts===true&&current.league==='NFL':shownId===current.id)||reject('shown-bout-changed');
}
function pruneCelebrations(){
celebrationQueue=celebrationQueue.filter(validCelebration);
if(!celebrationQueue.length&&!activeCelebration){clearTimeout(celebrationTimer);celebrationTimer=null;}
if(activeCelebration&&!validCelebration(activeCelebration)){
clearTimeout(celebrationTimer);celebrationTimer=null;activeCelebration=null;celebrationGame=null;$('#celebration').hidden=true;$('#celebrationContent').innerHTML='';
}
}
function queueCelebrations(items){
const keys=new Set([...celebrationQueue,...(activeCelebration?[activeCelebration]:[])].map(item=>item.event.key));
for(const item of items)if(!keys.has(item.event.key)){celebrationQueue.push(item);keys.add(item.event.key);if(item.game.league==='UFC')liveTracker.ufcWinner.record('presentation','queued',item.game);}
celebrationQueue=celebrationQueue.slice(0,state?.config.marchMadness===true?32:16);
}
function scheduleCelebrations(waitForReplay=false,minimumLead=0){
if(!celebrationQueue.length||celebrationTimer||activeCelebration||teamFinalSurface.active)return;
if(hatTrickSurface.active){celebrationTimer=setTimeout(nextCelebration,250);return;}
if(waitForReplay||replayRunning)celebrationTimer=setTimeout(nextCelebration,waitForReplay?Math.max(REPLAY_DURATION_MS+200,minimumLead):250);else nextCelebration();
}
function nextCelebration(){
const completed=activeCelebration;
clearTimeout(celebrationTimer);celebrationTimer=null;pruneCelebrations();
if(completed&&completed===activeCelebration&&completed.event.kind==='win'&&['NFL','NCAAF','NHL'].includes(completed.game.league)&&state?.config.showPlays&&validCelebration(completed)){
activeCelebration=null;celebrationGame=null;$('#celebration').hidden=true;$('#celebrationContent').innerHTML='';
if(teamFinalSurface.start(completed,finalViewKey())){render();return;}
}
if((hatTrickSurface.active||replayRunning)&&celebrationQueue.length){celebrationTimer=setTimeout(nextCelebration,250);return;}
let next;while(celebrationQueue.length){const candidate=celebrationQueue.shift();if(validCelebration(candidate)){next=candidate;break;}}
if(!next){
const viewKey=finalViewKey();
const receipt=completed&&completed===activeCelebration&&completed.event.kind==='touchdown'&&validCelebration(completed)&&
(!completed.allNfl||completed.leadViewKey===viewKey)
?{gameId:completed.game.id,startsAt:completed.game.startsAt,playId:completed.event.play?.id,teamId:completed.event.teamId,viewKey,hold:true}:null;
const hockeyReceipt=completed&&completed===activeCelebration&&completed.event.kind==='goal'&&completed.game.league==='NHL'&&completed.goalViewKey===viewKey&&validCelebration(completed)?{...completed,viewKey}:null;
clearCelebrations();
if(receipt||hockeyReceipt){completedTdBeat=receipt;completedHockeyGoal=hockeyReceipt;render();}
return;
}
completedHockeyGoal=null;
clearFootballCue();
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();
activeCelebration=next.event.kind==='goal'&&next.game.league==='NHL'?{...next,goalViewKey:finalViewKey()}:next;celebrationGame=next.game.id;$('#celebration').classList.toggle('scoring-takeover',['NFL','NCAAF','NHL','NBA','NCAAB'].includes(next.game.league)&&['touchdown','goal','win'].includes(next.event.kind));$('#celebration').classList.toggle('ufc-finish-takeover',next.game.league==='UFC'&&next.event.kind==='win');$('#celebrationContent').innerHTML=renderCelebration(next.event,next.game);$('#celebration').hidden=false;
fitScoringHeadline($('#celebrationContent'));
fitScorePortrait();
if(next.game.league==='UFC')liveTracker.ufcWinner.record('presentation','shown',next.game);
celebrationTimer=setTimeout(nextCelebration,CELEBRATION_DURATION_MS);
}
$('#dismissCelebration').onclick=clearCelebrations;
function updateLiveEvents(game,stale){
const enabled=state?.config.showCelebrations!==false;
const detailAge=game?.statsFetchedAt?Date.now()-playbackDelayMs(game)-Date.parse(game.statsFetchedAt):Infinity;
const fresh=!game?.displayFrozen&&!failed&&!stale&&!game?.statsStale&&detailAge>=0&&detailAge<90000;
const visible=!document.hidden&&!menu.open;
pruneCelebrations();
const winnerFresh=!game?.displayFrozen&&!failed&&!stale&&visible;
const events=game?.league==='UFC'&&ufcWinnerObservation?.id===game.id?ufcWinnerObservation.events:liveTracker.observe(game,{fresh:game?.league==='UFC'?winnerFresh:fresh&&visible,finalFresh:teamFinalBoardFresh(game,state?.feed),enabled,scoreEnabled:enabled||game?.league==='NHL'&&state?.config.showPlays===true,viewKey:JSON.stringify([shownEntryId,state?.config.mode,manualIds(state?.config||{})])});
return {fresh,events:events.filter(event=>!(enabled&&(state?.config.allNflTouchdownAlerts===true&&game?.league==='NFL'&&event.kind==='touchdown'||state?.config.marchMadness===true&&game?.league==='NCAAB'&&event.kind==='win')))};
}
function fitScoringHeadline(root=document){
for(const heading of root.querySelectorAll('.score-takeover-scoring:is(.score-takeover-goal,.score-takeover-touchdown) > h2')){
const card=heading.parentElement,space=card.clientWidth-108;
if(space<=0)continue;
heading.style.fontSize='';
let size=parseFloat(getComputedStyle(heading).fontSize);
const radians=4*Math.PI/180;
for(let pass=0;pass<4;pass++){
const width=heading.offsetWidth*Math.cos(radians)+heading.offsetHeight*Math.sin(radians);
if(width<=space||!Number.isFinite(size))break;
size=Math.max(1,Math.floor(size*(space-1)/width*100)/100);
heading.style.fontSize=`${size}px`;
}
}
}
const SCORE_PORTRAIT_MAX_SCALE=2.45;
let scoreWallScale=1;
function fitScorePortrait(img=$('#celebrationContent .score-takeover-headshot')){
if(!img?.complete||!img.naturalWidth||!img.naturalHeight)return;
const art=img.parentElement,card=art.parentElement,caption=card.querySelector('.score-takeover-caption');
if(caption)card.style.setProperty('--score-caption-height',`${caption.offsetHeight}px`);
const factor=tvProfile?1:Math.max(1,scoreWallScale*(window.devicePixelRatio||1));
const max=Math.min(1062,Math.floor(img.naturalHeight*SCORE_PORTRAIT_MAX_SCALE/factor));
const shown=Math.min(art.clientHeight,img.clientWidth*img.naturalHeight/img.naturalWidth,max);
img.style.setProperty('--score-portrait-max-height',`${max}px`);
const compact=shown<720;
card.classList.toggle('score-takeover-compact-photo',compact);
const lift=compact?Math.min(116,(720-shown)*.45,Math.max(0,art.clientHeight-shown)):0;
img.style.setProperty('--score-portrait-lift',`${Math.round(lift)}px`);
card.style.removeProperty('--score-title-join');
if(tvProfile&&card.classList.contains('score-takeover-touchdown')){
const heading=card.querySelector('h2'),paintedTop=art.offsetTop+art.clientHeight-shown-lift;
if(heading){
const room=paintedTop-heading.offsetTop-heading.offsetHeight-56;
card.style.setProperty('--score-title-join',`${Math.round(Math.min(148,Math.max(0,room)))}px`);
}
}
art.classList.add('portrait-ready');
}
function resize(){
const turn=['cw','ccw'].includes(rotation),w=turn?innerHeight:innerWidth,h=turn?innerWidth:innerHeight;
const scale=Math.min(w/1080,h/1920),wall=$('#wall');
scoreWallScale=scale;
const reclaim=Math.max(0,(h-1920*scale)/2-12*scale),height=1920+reclaim/scale;
const shift=reclaim/2;
wall.style.height=`${height}px`;
wall.style.top=`calc(50% - ${turn?0:shift}px)`;
wall.style.left=`calc(50% + ${rotation==='cw'?shift:rotation==='ccw'?-shift:0}px)`;
wall.classList.toggle('compact-stat-rows',height<2020);
wall.style.transform=`translate(-50%, -50%) rotate(${rotation==='cw'?90:rotation==='ccw'?-90:0}deg) scale(${scale})`;
fitScorePortrait();
}
addEventListener('resize',()=>{resize();fitLiveTeamNames($('#featured'));fitScoringHeadline($('#celebrationContent'));});resize();
document.fonts?.ready?.then(()=>{fitLiveTeamNames($('#featured'));fitScoringHeadline($('#celebrationContent'));fitScorePortrait();});
document.fonts?.addEventListener?.('loadingdone',()=>{fitScoringHeadline($('#celebrationContent'));fitScorePortrait();});
$('#openMenu').onclick=()=>{allNflTracker.reset();marchMadnessTracker.reset();liveTracker.ufcWinner.reset();surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();updateTracker.reset();clearCelebrations();stopBasketballMotion();menu.showModal();};$('#closeMenu').onclick=()=>menu.close();
for(const b of document.querySelectorAll('[data-rotate]'))b.onclick=()=>{rotation=b.dataset.rotate;const url=new URL(location);url.searchParams.set('rotate',rotation);history.replaceState(null,'',url);resize();};
$('#fullscreen').onclick=async()=>{try{await document.documentElement.requestFullscreen();menu.close();}catch{$('#screenHint').textContent='This browser did not allow fullscreen. Hide its toolbar manually if possible.'}};
addEventListener('keydown',e=>{if(e.key==='Escape'){if(menu.open)menu.close();clearCelebrations();}if((e.key==='m'||e.key==='Menu')&&!menu.open){allNflTracker.reset();marchMadnessTracker.reset();liveTracker.ufcWinner.reset();surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();updateTracker.reset();clearCelebrations();stopBasketballMotion();menu.showModal();}});
function featuredUfcRank(game,team){
if(!game||game.league!=='UFC'||!['scheduled','inprogress'].includes(game.status)||game.sample||game.scoreboardStale||game.selectedSnapshot||game.displayFrozen||game.phaseUncertain||game.ufcPhase==='unconfirmed')return '';
const rows=(state?.feed?.content?.ufcMatchupRanks?.[game.id]||[]).filter(r=>r.teamId===team.id&&r.eventId===game.eventId&&r.competitionId===game.competitionId&&r.startsAt===game.startsAt);
if(rows.length!==1)return '';
const r=rows[0],age=Date.now()-Date.parse(r.observedAt);
if(!Number.isFinite(age)||age<0||age>7*86400000)return '';
const champion=r.role==='champion'&&r.rank===null,contender=r.role==='contender'&&Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=15;
if(!champion&&!contender)return '';
const label=`UFC Media · ${r.division} ${champion?'champion':`ranked #${r.rank}`}`;
return `<sup class="ufc-header-rank${champion?' is-champion':''}" aria-label="${esc(label)}" title="${esc(label)}">${champion?'C':`#${r.rank}`}</sup>`;
}
const team=(t,ufc,game)=>{
const preview=game?.status==='scheduled',boxing=game?.league==='BOXING'&&preview,combat=ufc||boxing,record=boxing?boxingPreviewRecord(game,t):t.record,liveUfc=ufc&&game.status==='inprogress',country=liveUfc&&t.countrySource==='espn-citizenship'?verifiedCountryLabel(t.country):'';
const countryRow=liveUfc?`<span class="featured-fighter-country">${country?`<span aria-hidden="true">${countryFlag(country)}</span> ${esc(country)}`:''}</span>`:'';
const rank=ufc&&game?.league==='UFC'?featuredUfcRank(game,t):boxing?featuredBoxingStanding(game,t):game?.league==='NCAAB'&&Number.isInteger(t.rank)&&t.rank>=1&&t.rank<=25?`<sup class="basketball-rank">#${t.rank}</sup> `:'';
const upcomingPicks=combat&&preview?renderPreviewFavoriteBadge(game,t,{approvedUfc:ufc}):'';
const badges=liveUfc?`<span class="featured-fighter-picks">${renderLiveUfcAnalystBadges(game,t)}</span>`:upcomingPicks?`<span class="featured-fighter-picks">${upcomingPicks}</span>`:'';
return `<div class="team ${combat?'fighter':''}">${combat?`<div class="featured-fighter-identity">${(boxing&&featuredBoxingPortrait(game,t,{tvPreview:tvProfile}))||teamMark(t,{fighter:true,large:true})}${record?`<span class="featured-fighter-record">${esc(record)}</span>`:''}${renderLiveMarketSlot(game,t)}${renderLiveUfcPreFightMoneyline(game,t)}${badges}</div>`:`<div class="featured-team-identity">${teamMark(t,{large:true,tvHeader:tvProfile})}${renderTeamStanding(t,game)}${renderLiveMarketSlot(game,t)}${renderFootballTimeouts(game,t)}${renderLiveTeamPregame(game,t)}</div>`}<div class="team-score-name"${!ufc&&game?.status==='inprogress'&&['NFL','NHL','NCAAF','NBA','NCAAB'].includes(game.league)?` data-live-team-name="${esc(t.name)}"`:''}>${!ufc&&game?.status==='inprogress'&&['NFL','NHL','NCAAF','NBA','NCAAB'].includes(game.league)?renderLiveTeamName(t,game):preview&&!combat?renderPreviewTeamName(t,game):`<h2>${preview?`<span title="${esc(t.name)}">${rank}${esc(t.name)}</span>`:`${rank}${esc(t.name)}`}</h2>`}${countryRow}${renderFeaturedMoneyline(game,t,combat&&preview?{externalAnalystBadge:Boolean(upcomingPicks)}:undefined)}${preview||game?.league==='BOXING'||(ufc&&t.score===null&&!t.winner)?'':`<div class="big-score ${ufc?'fighter-score':''}">${t.score===null?(ufc?(t.winner?'WINNER':esc(t.record||'FIGHTER')):'—'):esc(t.score)}</div>`}</div></div>`;
};
for(const id of rails.keys()){
$('#'+id).addEventListener('click',event=>{const button=event.target.closest('[data-rail-step]');if(button)rails.get(id).ticker?.move(Number(button.dataset.railStep));});
}
let previousRailFrame=null;
function tickRails(now){
const paused=reducedMotion()||menu.open||document.hidden||failed||Boolean(state?.config.gameScroll?.paused);
const delta=tickerDelta(previousRailFrame,now,paused);previousRailFrame=now;
for(const rail of rails.values())if(rail.ticker)rail.ticker.advance(delta,paused||rail.ticker.container.hidden);
requestAnimationFrame(tickRails);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopBasketballMotion();allNflTracker.reset();marchMadnessTracker.reset();liveTracker.ufcWinner.reset();previousRailFrame=null;if(document.hidden)for(const rail of rails.values())rail.ticker?.parkMotion();surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();updateTracker.reset();clearCelebrations();});
motionPreference?.addEventListener?.('change',()=>{if(reducedMotion())stopBasketballMotion();surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();updateTracker.reset();});
if(typeof requestAnimationFrame==='function')requestAnimationFrame(tickRails);
const scrollZone={timeZone:'America/Toronto'};
function keepLiveSurface(root,html,{hockey=false}={}){
const selector=hockey?':scope > .rink-surface[data-rink-key]':':scope > .court-surface[data-court-key]',key=hockey?'rinkKey':'courtKey';
const panel=root.firstElementChild,oldCourt=panel?.querySelector(selector);
if(!oldCourt?.dataset[key]||document.hidden||menu.open||reducedMotion())return false;
const template=document.createElement('template');template.innerHTML=html;
const next=template.content.firstElementChild,court=next?.querySelector(selector);
if(!court||court.dataset[key]!==oldCourt.dataset[key])return false;
const prior=[...panel.children],updates=[...next.children];
if(prior.length!==updates.length||prior.indexOf(oldCourt)!==updates.indexOf(court))return false;
panel.className=next.className;
for(let i=0;i<prior.length;i++)if(prior[i]!==oldCourt&&prior[i].outerHTML!==updates[i].outerHTML)prior[i].replaceWith(updates[i]);
return true;
}
function stopBasketballMotion(){
const scene=document.querySelector('#support .court-story[data-court-duration]');
const end=Number(scene?.dataset.courtDuration),svg=scene?.ownerSVGElement;
if(svg&&end>0&&Number.isFinite(end))svg.setCurrentTime?.(end+.05);
}
function renderRail(id,games,config,feed,selection){
const upcoming=selection.kind==='upcoming',rail=rails.get(id),title=selection.label||(upcoming?'Upcoming':'Live Now'),emptyUpcoming='No upcoming games in the selected sports’ current window.';
const localDay=upcoming?scheduleWindow(scrollZone).startDate:null;
const now=Date.now(),railsOdds=upcoming?new Map(games.map(g=>[g.id,scrollMarketSelection(g,now)])):null;
const freshnessKey=JSON.stringify([failed,feed.provider,localDay,games.map(g=>[scoreboardIsStale(g,feed),railsOdds?.get(g.id)?.kind])]);
if(rail.games===games&&rail.config===config&&rail.freshnessKey===freshnessKey&&rail.selection===selection.kind)return;
rail.games=games;rail.config=config;rail.freshnessKey=freshnessKey;rail.selection=selection.kind;
const contentKey=JSON.stringify([games,freshnessKey,selection.kind,selection.message,config.timeZone]);
if(rail.contentKey===contentKey)return;rail.contentKey=contentKey;
const leagues=[...new Set(games.map(g=>g.league))].filter(league=>['NFL','NHL','NCAAF','UFC','NBA','NCAAB','BOXING'].includes(league));
const boxing=games.filter(game=>game.league==='BOXING');
const boxingSummary=boxing.length&&boxing.every(game=>game.eventId===boxing[0].eventId)?boxing[0]:{league:'BOXING',status:'scheduled'};
const leagueSummary=selection.kind==='unavailable'?'COVERAGE UNCONFIRMED':leagues.length?`<span class="rail-leagues" aria-label="Leagues in this scroll">${leagues.map(league=>league==='BOXING'?matchupLeagueMark(boxingSummary):leagueMark(league)).join('')}</span>`:'No games';
const cards=games.map(g=>{
const stale=failed||scoreboardIsStale(g,feed),ufcCard=upcoming&&g.league==='UFC';
if(stale)g={...g,scoreboardStale:true,odds:null};
const start=upcoming?formatScrollStart(g,scrollZone,localDay):null,cardTitle=g.upcomingCard?.title||g.cardTitle||'UFC fight card';
const status=stale?'STALE':[g.period,g.clock].filter(Boolean).join(' · ')||g.statusLabel;
const timing=upcoming?`<p class="rail-start" aria-label="${esc(start.full)}" title="${esc(start.full)}">${esc(start.compact)}</p>`:`<p class="rail-status${stale?' rail-stale':''}">${esc(status)}</p>`;
const prices=!stale&&upcoming?scrollMarketOdds(g,{...scrollZone,now,selection:railsOdds?.get(g.id)}):null;
const oddsNote=upcoming?(stale?'STALE':prices?.note||(ufcCard?'Odds unavailable':'')):'';
const footerNote=[start?.context,oddsNote].filter(Boolean);
return `<article data-game-id="${esc(g.id)}" data-scroll-league="${esc(g.league)}" ${ufcCard?`data-card-id="${esc(g.upcomingCard?.id||g.eventId||g.id)}"`:''} class="rail-card ${upcoming?'upcoming-card-tv':'live-card-tv'}${ufcCard?' ufc-upcoming-card':''}"><div class="rail-card-heading"><span class="rail-card-league">${matchupLeagueMark(g)}${g.sample?'<small>DEMO</small>':''}</span>${timing}</div>${ufcCard?`<p class="rail-card-title" title="${esc(cardTitle)}">${esc(cardTitle)}</p>`:''}<div class="rail-teams">${g.teams.map(t=>`<div class="rail-team">${(upcoming&&g.league==='BOXING'&&upcomingBoxingIdentity(g,t,{tvPreview:tvProfile}))||teamIdentity(t,{fighter:g.league==='UFC'||g.league==='BOXING'})}${upcoming?(prices?.values.get(t.id)||(ufcCard?'<span class="rail-odds-unavailable" aria-label="Odds unavailable">—</span>':'')):''}${!upcoming?`<b>${t.score===null?(t.winner?'W':'—'):esc(t.score)}</b>`:''}</div>`).join('')}</div><div class="rail-card-footer"><div class="rail-broadcast">${broadcastBadges(g,{compact:true})}</div>${footerNote.length?`<div class="rail-footnote${stale?' rail-stale':''}" title="${esc(footerNote.join(' · '))}">${footerNote.map(v=>`<span>${esc(v)}</span>`).join('')}</div>`:''}</div></article>`;
}).join('');
const controls=upcoming?'':`<button data-rail-step="-1" aria-label="Previous ${title.toLowerCase()}" ${games.length<2?'disabled':''}>←</button><button data-rail-step="1" aria-label="Next ${title.toLowerCase()}" ${games.length<2?'disabled':''}>→</button>`;
const html=`<div class="rail-heading"><h3>${title}${selection.kind==='live'?'<span class="live-dot"></span>':''}</h3><div class="rail-navigation"><span>${leagueSummary}</span>${controls}</div></div><div class="rail-viewport" tabindex="0" aria-label="${title}, horizontally scrollable"><div class="rail-track">${cards||`<div class="rail-empty">${esc(selection.message||(upcoming?emptyUpcoming+(feed.provider!=='sample'?' Source coverage may be incomplete.':''):'No live games right now'))}</div>`}</div></div>`;
if(rail.html!==html){
const content=cards||`<div class="rail-empty">${esc(selection.message||(upcoming?emptyUpcoming+(feed.provider!=='sample'?' Source coverage may be incomplete.':''):'No live games right now'))}</div>`;
if(!rail.mounted){
$('#'+id).innerHTML=html;rail.mounted=true;rail.title=title;
rail.ticker=new RailTicker($('#'+id),$(`#${id} .rail-viewport`),$(`#${id} .rail-track`),{composite:tvProfile});
}
rail.ticker.update(content);
const heading=$(`#${id} .rail-heading h3`);if(heading&&rail.headingKey!==title)heading.innerHTML=`${esc(title)}${selection.kind==='live'?'<span class="live-dot"></span>':''}`;
const viewport=$(`#${id} .rail-viewport`);viewport?.setAttribute?.('aria-label',`${title}, horizontally scrollable`);
const buttons=$('#'+id).querySelectorAll?.('[data-rail-step]')||[];
for(const button of buttons)button.setAttribute?.('aria-label',`${Number(button.dataset.railStep)<0?'Previous':'Next'} ${title.toLowerCase()}`);
if(rail.upcoming!==upcoming){const nav=$(`#${id} .rail-navigation`);if(nav)nav.innerHTML=`<span>${leagueSummary}</span>${controls}`;rail.upcoming=upcoming;}
const meta=$(`#${id} .rail-navigation>span`);if(meta&&rail.leagueSummary!==leagueSummary)meta.innerHTML=leagueSummary;
rail.headingKey=title;rail.leagueSummary=leagueSummary;
rail.html=html;
}
}
function renderGameRails(feed,config){
const selection=gameScrollRows(feed.games,config,failed?{...feed,stale:true}:feed);
const rowIds=selection.games.map(game=>game.id).join('|');
if(scrollSelectionCache?.feed===feed&&scrollSelectionCache.config===config&&scrollSelectionCache.kind===selection.kind&&scrollSelectionCache.rowIds===rowIds)selection.games=scrollSelectionCache.games;
else scrollSelectionCache={feed,config,kind:selection.kind,rowIds,games:selection.games};
const root=$('#around');root.hidden=selection.kind==='off';
root.setAttribute?.('aria-label',selection.kind==='off'?'Game Scroll':selection.label);
$('#wall').classList.toggle('has-game-scroll',!root.hidden);
if(!root.hidden)renderRail('around',selection.games,config,feed,selection);
renderContentTicker(feed,config);
}
function renderContentTicker(feed,config){
const root=$('#contentTicker'),fantasy=config.bottomPanel==='fantasy',enabled=fantasy||Boolean(config.statsCards?.enabled);
root.classList.toggle('fantasy-active',fantasy);
if(fantasy){
 root.hidden=false;$('#wall').classList.toggle('has-playlist-ticker',true);
 const pick=chooseFantasyMatchup(feed.fantasyMatchups,Date.now());
 const html=renderFantasyMatchup(pick,feed.games,{timeZone:config.timeZone});
 const provider=pick.item?.provider||null;
 if(html!==fantasyHtml){
  const switchLeague=provider&&fantasyProvider&&provider!==fantasyProvider&&!document.hidden&&!menu.open&&!failed&&!reducedMotion();
  const previous=switchLeague?root.firstElementChild:null;
  root.innerHTML=html;fantasyHtml=html;
  if(previous?.animate){
   previous.classList.add('fantasy-previous');previous.setAttribute('aria-hidden','true');root.append(previous);
   previous.animate([{opacity:1},{opacity:0}],{duration:180,easing:'ease-out'}).onfinish=()=>previous.remove();
  }
 }
 fantasyProvider=provider;
 contentTicker=false;leagueCardKeys.fill(null);leagueCardHtml.fill(null);return;
}
if(fantasyHtml!==null){root.innerHTML='';fantasyHtml=null;fantasyProvider=null;}

root.hidden=!enabled;$('#wall').classList.toggle('has-playlist-ticker',enabled);
root.classList.add('content-cards');
const cards=statsCardClock.choose(config,feed.content?.leaderboardDatasets??feed.content?.datasets??[],{paused:document.hidden||menu.open||failed,rowsPerPage:6});
if(!enabled){leagueCardKeys.fill(null);return;}
if(!contentTicker){
root.innerHTML='<div class="rail-heading"><h3>Leaderboard</h3><span class="stats-cards-caption">STANDINGS &amp; LEADERS</span></div><div class="league-card-grid"><div class="league-card-slot" id="leagueCardLeft"></div><div class="league-card-slot" id="leagueCardRight"></div></div>';
contentTicker=true;
}
const single=!tvProfile&&cards.filter(Boolean).length===1;
const pageKeys=cards.map(card=>card?.key??null),canAnimate=leagueCardKeys.some(Boolean)&&tvProfile&&!reducedMotion()&&!document.hidden&&!menu.open&&!failed;
root.classList.toggle('leaderboard-single',single);
for(let i=0;i<2;i++){
const slot=$(i?'#leagueCardRight':'#leagueCardLeft');
slot.hidden=single&&!cards[i];
const html=cards[i]?renderCompactContentCard(cards[i],config):single?'':renderEmptyStatsCard(config.statsCards.cards[i],config);
if(html!==leagueCardHtml[i]){
slot.innerHTML=html;leagueCardHtml[i]=html;
if(canAnimate&&pageKeys[i]&&pageKeys[i]!==leagueCardKeys[i]){
(slot.firstElementChild||slot.querySelector?.('.league-card-rows'))?.animate?.([{opacity:.78},{opacity:1}],
{id:'leaderboard-page-enter',duration:170,easing:'ease-out'});
}
}
leagueCardKeys[i]=pageKeys[i];
}
}
function render(){
if(!state)return;const {config}=state;const feed=retainLocalSnapshot(state.feed,config);
const delayKey=JSON.stringify([config.nflDelaySeconds??10,config.nhlDelaySeconds??10,config.ncaafDelaySeconds??10]);
const ufcDelay=config.ufcDelaySeconds??0,ufcDelayChanged=ufcDelaySettingsSignature!==null&&ufcDelaySettingsSignature!==ufcDelay&&shownGame?.league==='UFC';
ufcDelaySettingsSignature=ufcDelay;
if(delaySettingsSignature!==null&&delaySettingsSignature!==delayKey||ufcDelayChanged){
allNflTracker.reset();marchMadnessTracker.reset();nflFieldHolder.reset();
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();replayRunning=false;clearCelebrations();liveTracker.reset();updateTracker.reset();ufcStrikeTracker.reset();
if(transitionTimer)clearTimeout(transitionTimer);transitionTimer=null;transitionReady=null;transitionTarget=null;shownId=undefined;shownGame=null;shownEntryId=null;transitionOpacity('1');lastSignature='';lastSupportSignature='';lastFeaturedHtml='';gameRotation.key=null;
}
delaySettingsSignature=delayKey;
const allEvents=allNflTracker.observe(feed,{enabled:config.showCelebrations!==false&&config.allNflTouchdownAlerts===true,fresh:!failed&&!feed.stale,visible:!document.hidden&&!menu.open});
pruneCelebrations();queueCelebrations(allEvents.map(item=>({...item,allNfl:true,leadViewKey:item.game.id===shownId?finalViewKey():null})));
const marchWins=marchMadnessTracker.observe(feed,{enabled:config.showCelebrations!==false&&config.marchMadness===true,fresh:!failed&&!feed.stale,visible:!document.hidden&&!menu.open,delaySeconds:config.ncaabDelaySeconds??10});
queueCelebrations(marchWins.map(item=>({...item,marchMadness:true})));
let game=displayGame(feed,config);
const stale=failed||Boolean(feed.stale)||(!game?.displayFrozen&&scoreboardIsStale(game,feed));
if(stale&&game)game={...game,scoreboardStale:true,odds:null,marketFavorite:null,liveMarketWinChance:null,analystPicks:game.analystPicks&&game.analystPicks.status!=='not-applicable'?{...game.analystPicks,status:'stale',picks:[],consensus:null,note:'Matchup data is stale. Analyst selections are hidden until the matchup is confirmed.'}:game.analystPicks};
const detailAge=game?.statsFetchedAt?Date.now()-playbackDelayMs(game)-Date.parse(game.statsFetchedAt):null;
if(game?.provider==='ESPN'&&game.status!=='scheduled'&&!game.displayFrozen)game={...game,statsStale:Boolean(game.statsStale||failed||detailAge!==null&&(!Number.isFinite(detailAge)||detailAge>=90000))};
const previewIds=gameRotation.cardPreview?.ids||(feed.rotation?.entries||[]).map(e=>e.gameId),previewIndex=previewIds.indexOf(game?.id),nextPreview=[...previewIds.slice(previewIndex+1),...previewIds.slice(0,Math.max(0,previewIndex))].map(id=>feed.games.find(g=>g.id===id)).find(g=>g?.league==='UFC'&&g.status==='scheduled');
ufcPreviewImages.prepare(game?.league==='UFC'&&game.status==='scheduled'&&!stale?[game,nextPreview].filter(Boolean):[]);
const boxStage=Boolean(tvProfile&&game?.league==='BOXING'&&game.status==='scheduled');
const nextBox=tvProfile&&!stale?nextScheduledBoxingPreview(feed,config,shownEntryId,game,gameRotation.cardPreview):null;
const boxSources=boxStage?boxingPreviewPortraitSources(game,{tvPreview:true}):{};
boxingPreviewImages.prepare(stale?{}:boxSources,stale||!nextBox?{}:boxingPreviewPortraitSources(nextBox,{tvPreview:true}));
boxingPreviewImages.present(boxStage?JSON.stringify([game.id,game.startsAt,game.eventId]):null,stale?{}:boxSources);
const footballState=nflFieldHolder.observe(game,{fresh:!stale,visible:!document.hidden&&!menu.open});
const {fresh,events}=updateLiveEvents(game,stale),replay=getPlayReplay(game||{});
if(!fresh||game?.league!=='NHL')syncHockeyGoal(game,{fresh:false,allowed:false});
if(!fresh){hatTrickSurface.stop();surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();}
const animate=updateTracker.observe(game,{fresh,enabled:config.showPlays&&!reducedMotion(),visible:!document.hidden&&!menu.open})&&(['UFC','NBA','NCAAB'].includes(game?.league)||replay.eligible&&!surfacePlay(game));
const strikeHighlights=ufcStrikeTracker.observe(game,{fresh,enabled:config.showPlays&&!reducedMotion(),visible:!document.hidden&&!menu.open});
if(config.showCelebrations!==false){soloHockeyGoal=null;queueCelebrations(events.map(event=>({event,game})));}
else{
const latest=(game?.liveDetails?.plays??game?.plays??[])[0];
if(!fresh||game?.league!=='NHL'||!config.showPlays||document.hidden||menu.open||reducedMotion()||transitionTimer||soloHockeyGoal?.gameId!==game?.id||soloHockeyGoal?.playId!==latest?.id)soloHockeyGoal=null;
const goal=events.find(e=>e.kind==='goal'&&e.play?.id===latest?.id);
if(fresh&&game?.league==='NHL'&&goal&&config.showPlays&&!document.hidden&&!menu.open&&!reducedMotion()&&!transitionTimer)soloHockeyGoal={gameId:game.id,playId:goal.play.id};
}
const goalCandidate=celebrationQueue[0];
const goalPlayId=fresh&&game?.league==='NHL'&&game.status==='inprogress'&&config.showPlays&&!reducedMotion()&&!transitionTimer&&!activeCelebration&&!hatTrickSurface.active&&!teamFinalSurface.active&&goalCandidate?.game.id===game.id&&goalCandidate.event.kind==='goal'&&validCelebration(goalCandidate)?goalCandidate.event.play?.id:soloHockeyGoal?.playId??null;
const hockeyGoalPlan=goalPlayId?surfacePlay(game,{confirmedGoal:true,confirmedGoalPlayId:goalPlayId}):null;
const resumePlayer=fresh&&config.showPlays&&!document.hidden&&!menu.open&&!activeCelebration&&!transitionTimer&&!reducedMotion()?surfacePlayPlayer.resumePlan(game):null;
const goalSketch=hockeyGoalPlan?.kind==='goal'&&hockeyGoalPlan.shotScene;
if(fresh&&config.showPlays&&config.showCelebrations!==false&&!document.hidden&&!menu.open&&!activeCelebration)for(const event of events)if(event.hatTrick){
const view=finalViewKey();
if(goalSketch&&goalCandidate?.event.key===event.key)setTimeout(()=>{
if(finalViewKey()===view&&celebrationQueue.some(item=>item.event.key===event.key&&validCelebration(item))&&!activeCelebration){
hatTrickSurface.start({event,game},view);render();
}
},hockeyGoalPlan.duration);
else hatTrickSurface.start({event,game},view);
}
const advancedFootballCue=observeFootballBeatAdvance(game,fresh&&!document.hidden&&!menu.open);
const headOfQueue=celebrationQueue[0],latestCuePlay=(game?.liveDetails?.plays??game?.plays??[])[0];
const cueTdPlay=headOfQueue?.game.id===game?.id&&headOfQueue?.event.kind==='touchdown'?(game.liveDetails?.plays??game.plays??[]).find(p=>p.id===headOfQueue.event.play?.id):null;
const scoreCueOpts={fresh,visible:!document.hidden&&!menu.open&&!transitionTimer,showPlays:config.showPlays,reducedMotion:reducedMotion(),
blocked:Boolean(activeCelebration||replayRunning||hatTrickSurface.active||teamFinalSurface.active),queueHeadMatch:Boolean(headOfQueue&&headOfQueue.game.id===game?.id&&(!headOfQueue.allNfl||headOfQueue.leadViewKey===finalViewKey())&&validCelebration(headOfQueue))};
const scoreCue=headOfQueue&&touchdownLeadPlan(game,cueTdPlay,{
kind:headOfQueue.event.kind,gameId:headOfQueue.game.id,teamId:headOfQueue.event.teamId,playId:headOfQueue.event.play?.id,eventKey:headOfQueue.event.key
},scoreCueOpts);
if(!scoreCue)scheduleCelebrations(animate||Boolean(goalSketch),goalSketch?hockeyGoalPlan.duration+120:0);
const warning=failed?'CONNECTION LOST · LAST SCREEN RETAINED':feed.provider==='sample'?'DEMO · FICTIONAL DATA':game?.awaitingUfcResult?'AWAITING OFFICIAL RESULT · LAST LIVE SNAPSHOT':game?.displayFrozen?'SYNCING WITH TV · LAST SAFE SNAPSHOT':stale?'SOURCE STALE · LAST KNOWN DATA':game?.statsStale?'GAME DETAILS STALE':feed.status==='partial'?'PARTIAL SOURCE COVERAGE':feed.provider==='thesportsdb'?'LIMITED SOURCE COVERAGE':'';
$('#dataBanner').hidden=!warning;$('#dataBanner').className=`data-banner ${feed.provider==='sample'?'sample':'error'}`;$('#dataBanner').textContent=warning;
renderGameRails(feed,config,game?.id);
$('#support').classList.toggle('has-team-preview',game?.status==='scheduled'&&game?.league!=='UFC');
const seasonLeaders=game?.status==='scheduled'?validPositionSeasonLeaders(game):null;
statRotation.sync($('#support .stat-rotator'),{cycle:game?.status==='scheduled'&&config.mode!=='redzone',paused:previewPlaybackPaused()});
const syncSurfaceBreak=()=>{
hatTrickSurface.sync($('#support'),game,{fresh,enabled:config.showPlays&&config.showCelebrations!==false,visible:!document.hidden&&!menu.open&&!activeCelebration&&!transitionTimer,viewKey:finalViewKey()});
teamFinalSurface.sync($('#support'),game,{fresh,enabled:config.showPlays&&config.showCelebrations!==false,visible:!document.hidden&&!menu.open&&!activeCelebration&&!transitionTimer,viewKey:finalViewKey()});
const motionAllowed=fresh&&config.showPlays&&!document.hidden&&!menu.open&&!activeCelebration&&!reducedMotion()&&!game?.statsStale&&!game?.scoreboardStale&&!game?.displayFrozen&&game?.status==='inprogress';
$('#support').classList.toggle('stoppage-motion',Boolean(motionAllowed));
const ownPendingGoal=Boolean(goalSketch);
const sketchBlocked=Boolean(activeCelebration)||(!ownPendingGoal&&(Boolean(celebrationTimer)||celebrationQueue.length>0))||Boolean(hatTrickSurface.active)||Boolean(teamFinalSurface.active);
$('#support').classList.toggle('surface-sketch-blocked',sketchBlocked);
surfacePlayPlayer.sync($('#support'),game,{fresh,enabled:config.showPlays,visible:!document.hidden&&!menu.open&&!transitionTimer,reducedMotion:reducedMotion(),blocked:sketchBlocked,confirmedGoal:Boolean(goalSketch),confirmedGoalPlayId:goalSketch?goalPlayId:null,resumePlayer});
$('#support').classList.toggle('hockey-play-ready',Boolean(motionAllowed&&game.league==='NHL'&&!transitionTimer&&!document.hidden&&!menu.open));
footballKickPlayer.sync($('#support'),game,{fresh,enabled:config.showPlays,visible:!document.hidden&&!menu.open&&!transitionTimer,reducedMotion:reducedMotion(),blocked:sketchBlocked});
syncHockeyGoal(game,{fresh,allowed:motionAllowed&&!transitionTimer&&!sketchBlocked&&!replayRunning&&config.showCelebrations!==false});
$('#support').classList.toggle('football-play-ready',Boolean(motionAllowed&&!transitionTimer&&['NFL','NCAAF'].includes(game.league)));
surfaceBreakPlayer.sync($('#support'),game,{fresh,enabled:config.showPlays,visible:!document.hidden&&!menu.open&&!activeCelebration&&!transitionTimer,reducedMotion:reducedMotion()});
postgameSkaterPlayer.sync($('#support'),game,{fresh,enabled:config.showPlays,visible:!document.hidden&&!menu.open&&!activeCelebration&&!transitionTimer,reducedMotion:reducedMotion()});
};
const syncFootballCue=()=>{
if(!game){mountFootballCue(null,null,null);return;}
if(scoreCue){
const left=mountFootballCue(game,cueTdPlay,scoreCue);
if(left>0){if(!celebrationTimer)celebrationTimer=setTimeout(nextCelebration,left);}
else scheduleCelebrations(animate||Boolean(goalSketch),goalSketch?hockeyGoalPlan.duration+120:0);
}else{
const proof=latestCuePlay?.footballTry;
const receipt=completedTdBeat;
if(receipt&&(receipt.gameId!==game.id||receipt.startsAt!==game.startsAt||receipt.viewKey!==finalViewKey()||
(latestCuePlay?.id&&latestCuePlay.id!==receipt.playId)||game.status!=='inprogress'||config.showCelebrations===false||
(latestCuePlay&&(latestCuePlay.noPlay||latestCuePlay.retracted||latestCuePlay.cancelled||latestCuePlay.overturned))))completedTdBeat=null;
if(completedTdBeat&&attachedFootballTry(game,latestCuePlay))completedTdBeat.hold=false;
const sameTD=Boolean(completedTdBeat&&receipt.gameId===game.id&&receipt.viewKey===finalViewKey()&&receipt.playId===latestCuePlay?.id);
const localProof=proof?.gameId===game.id&&proof.startsAt===game.startsAt?proof:null;
const ownActive=footballBeat.active?.key===JSON.stringify([game.league,String(game.id),game.startsAt??null,String(latestCuePlay?.id),proof?.method==='kick'?'extra-point':'two-point']);
const tryPlan=tryBeatPlan(game,latestCuePlay,localProof,{...scoreCueOpts,
blocked:scoreCueOpts.blocked||Boolean(activeCelebration||celebrationTimer||celebrationQueue.length),
sameTouchdownCelebrationFinished:sameTD,freshPlayAdvance:advancedFootballCue||ownActive});
const hold=touchdownHoldPlan(game,latestCuePlay,completedTdBeat,{...scoreCueOpts,viewKey:finalViewKey(),
showCelebrations:config.showCelebrations!==false,blocked:scoreCueOpts.blocked||Boolean(celebrationTimer||celebrationQueue.length)});
mountFootballCue(game,latestCuePlay,tryPlan||hold);
}
};
previewBackground.sync($('#support .matchup-preview'),game,{stale});
const emptyManual=!game&&!feed.delayBuffering&&config.mode!=='redzone'&&!manualIds(config).length;
if(!emptyManual)standbyRotation.reset();
const standby=emptyManual?standbySpotlight(feed,config,Date.now(),{failed,rotation:standbyRotation,paused:document.hidden||menu.open}):null;
const standbyHtml=standby?standbyHeader(standby,config,{teamMark,leagueMark,broadcastBadges,tvProfile}):null;
const signature=JSON.stringify({standbyHtml,standbyTheme:standby?.theme,game,footballState,hockeyGoal:hockeyGoalPlan?.key??null,ufcHeaderRanks:game?.league==='UFC'?game.teams.map(t=>featuredUfcRank(game,t)):null,seasonLeadersAvailable:Boolean(seasonLeaders),showStats:config.showStats,showPlays:config.showPlays,oddsVisible:Boolean(displayOdds(game)),timeZone:config.timeZone,selectedId:config.selectedId,mode:config.mode,waiting:feed.rotation?.waiting,delayBuffering:feed.delayBuffering,delayShell:bufferingShell(feed,config),sourceUnavailable:failed||Boolean(feed.stale)});if(signature===lastSignature&&!resumePlayer){syncSurfaceBreak();syncFootballCue();return;}lastSignature=signature;
if(tvProfile){
const hero=$('#featured');
if(game&&(['NHL','NFL','NCAAF','UFC','NBA','NCAAB'].includes(game.league)||game.league==='BOXING'&&game.status==='scheduled')){
hero.dataset.broadcastLeague=game.league.toLowerCase();
hero.dataset.broadcastPhase=game.status;
}else{
delete hero.dataset.broadcastLeague;
delete hero.dataset.broadcastPhase;
}
}
if(!game&&feed.delayBuffering){
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();lastSupportSignature='';lastFeaturedHtml='';
const shell=bufferingShell(feed,config);
const entries=(shell?.teams||[]).slice(0,2);
const known=entries.length===2, hi=shell?.league==='UFC';
const tag=`<div class="sync-header__rail"><span class="sync-header__channel">${known?leagueMark(shell.league):''}<span>${known?'TV SYNC':'TV SYNC DELAY'}</span></span><span class="status-pill sync-header__pill">SYNCING</span></div>`;
const teams=known?`<div class="sync-header__matchup">${entries.map((t,i)=>`${i?'<span class="sync-header__vs" aria-hidden="true">VS</span>':''}<div class="sync-header__team">${teamMark(t,{fighter:hi,large:true,tvHeader:tvProfile})}<h2>${esc(t.name||'Team')}</h2></div>`).join('')}</div>`:'<div class="sync-header__empty"><h1>Buffering live coverage.</h1></div>';
$('#featured').innerHTML=`<div class="sync-header">${tag}${teams}<p class="sync-header__note">${known?'Matching your TV delay':'Waiting for the configured delay.'}</p></div>`;
if(!$('#support > .sync-studio'))$('#support').innerHTML=renderSyncWait();return;
}
if(!game&&config.mode==='redzone'){
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();lastSupportSignature='';lastFeaturedHtml='';
$('#featured').innerHTML=`<div class="redzone-wait">${leagueMark('NFL')}<span class="feature-mode">RED ZONE MODE</span><h1>Waiting for kickoff.</h1><p>${failed||feed.stale?'NFL source unavailable. Live status cannot be confirmed.':'No live NFL games reported.'} Coverage starts automatically when the feed reports a live game.</p><small>Your manual picks remain saved.</small></div>`;
$('#support').innerHTML='<article class="panel waiting-center"><span class="waiting-symbol">NFL</span><h2>Live coverage starts here.</h2><p>Red Zone automatically rotates through live NFL games as they become available.</p></article>';return;
}
if(standby){
surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();
if(lastFeaturedHtml!==standbyHtml){$('#featured').innerHTML=standbyHtml;lastFeaturedHtml=standbyHtml;}
const arenaKey='standby:'+standby.theme;
if(lastSupportSignature!==arenaKey){$('#support').innerHTML=standbyArena(standby.theme);lastSupportSignature=arenaKey;}
return;
}
if(!game){surfacePlayPlayer.stop();footballKickPlayer.stop();surfaceBreakPlayer.stop();postgameSkaterPlayer.stop();stopWhistle();stopReplay();lastSupportSignature='';lastFeaturedHtml='';$('#featured').innerHTML=`<div class="empty-state"><h1>${config.selectedId?'Selected game unavailable.':'Choose your game.'}</h1><p>${config.selectedId?'Your selection stays pinned. Choose another game on the remote whenever you are ready.':'Pick a game on your remote, then save it to this screen.'}</p></div>`;$('#support').innerHTML='<article class="panel waiting-center"><span class="waiting-symbol">↗</span><h2>Your game goes here.</h2><p>Live scores and upcoming matchups continue below.</p></article>';return;}
const ufc=game.league==='UFC',boxingPreview=game.league==='BOXING'&&game.status==='scheduled';
const gameDetail=game.league==='BOXING'?game.cardTitle:ufc?(game.cardSelection?.title||game.cardTitle||game.title||'UFC fight card'):featuredGameDetail(game);
const eventDate=ufc&&(game.startsAt||game.status==='scheduled')?formatUfcSegmentStart(game,config):'';
const downDistance=['NFL','NCAAF'].includes(game.league)&&game.status==='inprogress'&&/^[1-4](?:st|nd|rd|th)\s*(?:&|and)\s*(?:\d+|goal)\b/i.test(gameDetail||'');
const periodLabel=featuredPeriodLabel(game),gameClock=featuredGameClock(game);
const tvPreview=tvProfile&&game.status==='scheduled';
const startLabel=game.status==='scheduled'?(ufc?formatUfcSegmentStart(game,config):formatStart(game,config)):'';
const ufcStartContext=ufc?`${game.ufcSegmentLabel||'Segment'} start`:boxingPreview?(game.startsAt!==game.cardStartsAt?'Prelims start':'Main card start'):'';
const ufcStartPrefix=ufcStartContext&&`${ufcStartContext} · `;
const primaryStart=ufcStartPrefix&&startLabel.startsWith(ufcStartPrefix)?startLabel.slice(ufcStartPrefix.length):startLabel;
const venue=venueLabel(game.venue);
const broadcast=game.league==='BOXING'?esc(game.broadcast||''):broadcastBadges(game);
const tvPreviewDetails=`<div class="tv-preview-meta"><strong class="tv-preview-start">${esc(primaryStart)}</strong>${ufc||venue?`<small class="tv-preview-context">${[ufcStartContext,venue].filter(Boolean).map(esc).join(' · ')}</small>`:''}${broadcast?`<div class="featured-broadcast">${broadcast}</div>`:''}</div>`;
const mode=game.cardSelection?'CARD':config.mode==='redzone'?'RED ZONE':manualIds(config).length>1?'ROTATING':'';
const sportLabel={NHL:'NHL HOCKEY',NFL:'NFL FOOTBALL',NCAAF:'COLLEGE FOOTBALL',UFC:'UFC',NBA:'NBA BASKETBALL',NCAAB:'NCAAB · MEN’S BASKETBALL',BOXING:'BOXING'}[game.league]||'';
const tvMode=game.league==='BOXING'?game.cardTitle:['NBA','NCAAB'].includes(game.league)?[sportLabel,mode].filter(Boolean).join(' · '):tvPreview?(ufc?game.cardSelection?.title||game.cardTitle||sportLabel:[sportLabel,mode].filter(Boolean).join(' · ')):mode;
const statusText=game.sample?'DEMO':tvPreview&&(!game.statusLabel||/^(?:scheduled|pre[- ]?game|upcoming)$/i.test(game.statusLabel))?'UPCOMING':game.statusLabel;
const featuredHtml=`<div class="feature-top"><span class="feature-mode">${esc(tvMode)}</span>${matchupLeagueMark(game)}<div class="game-status"><span class="status-pill">${esc(statusText)}</span></div></div><div class="matchup${game.status==='scheduled'&&!ufc&&!boxingPreview?' matchup-preview-header':game.status==='inprogress'&&['NHL','NFL','NCAAF','NBA','NCAAB'].includes(game.league)?' matchup-live-header':ufc||boxingPreview?' matchup-combat-header'+(boxingPreview?' matchup-boxing-preview':'')+(game.status==='scheduled'?' matchup-combat-preview':game.status==='inprogress'?' matchup-combat-live':''):''}">${team(game.teams[0],ufc,game)}<div class="game-clock">${periodLabel?`<strong>${esc(periodLabel)}</strong>`:''}<span${String(gameClock).length>6?' class="clock-long"':''}>${esc(gameClock)}</span>${game.clock&&game.clockKind==='finish elapsed'?'<small>FINISH TIME</small>':''}</div>${team(game.teams[1],ufc,game)}</div>${renderLiveMarketSource(game)}<div class="game-detail${downDistance?' has-down-distance':''}">${tvPreview?tvPreviewDetails:`<span class="featured-detail-line">${esc(gameDetail)}</span>${eventDate?`<small class="featured-event-date">${esc(eventDate)}</small>`:''}${venue?`<small class="featured-venue">${esc(venue)}</small>`:''}<div class="featured-broadcast">${broadcast}</div>`}</div>`;
if(featuredHtml!==lastFeaturedHtml){if(!(tvProfile&&ufc&&game.status==='scheduled'&&patchUfcMetadata($('#featured'),lastFeaturedHtml,featuredHtml))){if(!(ufc&&game.status==='scheduled'&&ufcPreviewImages.replace($('#featured'),featuredHtml,'featured'))&&!(boxStage&&boxingPreviewImages.replace($('#featured'),featuredHtml,'featured')))$('#featured').innerHTML=featuredHtml;}lastFeaturedHtml=featuredHtml;fitLiveTeamNames($('#featured'));if(tvProfile)stampNewAnalystBadges($('#featured'),game.id,seenAnalystStamps);}
syncLiveMarketSlots($('#featured'),game);
if(ufc&&game.status==='scheduled')prepareUfcPortraits($('#featured'));
const ufcPreviewHtml=(ufc||boxingPreview)&&game.status==='scheduled'?renderMatchupPreview(game,{startLabel,timeZone:config.timeZone,tvPreview}):null;
const supportSignature=ufcPreviewHtml!==null?JSON.stringify([game.id,'ufc-preview',ufcPreviewHtml]):JSON.stringify({id:game.id,league:game.league,status:game.status,scheduleStatus:game.scheduleStatus,statusLabel:game.statusLabel,detail:game.detail,period:game.period,teams:game.teams,preview:game.preview,projectedLineup:game.projectedLineup?.expiresAt>Date.now()?game.projectedLineup.pages:null,seasonLeaders,analystPicks:game.analystPicks,marketFavorite:game.marketFavorite,odds:game.odds,oddsVisible:Boolean(displayOdds(game)),liveDetails:game.liveDetails,footballState,ufcStrikeRegions:game.ufcStrikeRegions,stats:game.stats,plays:game.plays,statsNote:game.statsNote,playsNote:game.playsNote,statsStale:game.statsStale,sample:game.sample,fresh,hockeyGoal:hockeyGoalPlan?[hockeyGoalPlan.key,hockeyGoalPlan.signature]:null,showStats:config.showStats,showPlays:config.showPlays,startLabel:game.status==='scheduled'?formatStart(game,config):''});
if(supportSignature!==lastSupportSignature||(resumePlayer&&$('#support [data-surface-retro]')?.dataset.surfaceRetro!==resumePlayer.key)){
const surfaceGeneration=++replaySurfaceGeneration;
lastSupportSignature=supportSignature;stopReplay();
if(game.status==='scheduled'){const html=ufcPreviewHtml??renderMatchupPreview(game,{startLabel,timeZone:config.timeZone,tvPreview});if(!(ufc&&ufcPreviewImages.replace($('#support'),html,'support'))&&!(boxStage&&boxingPreviewImages.replace($('#support'),html,'support')))$('#support').innerHTML=html;}
else{const html=renderLivePanel(game,{animate:ufc&&game.status==='inprogress'?false:animate,strikeHighlights,confirmedScore:events.some(e=>e.kind==='touchdown'),hockeyGoalPlan:goalSketch?hockeyGoalPlan:null,showStats:config.showStats,showPlays:config.showPlays,footballState,resumePlayer,tvProfile});if(!(ufc&&game.status==='inprogress'&&patchUfcLivePanel($('#support'),lastUfcLiveHtml,html))&&!(['NBA','NCAAB','NHL'].includes(game.league)&&keepLiveSurface($('#support'),html,{hockey:game.league==='NHL'})))$('#support').innerHTML=html;lastUfcLiveHtml=ufc&&game.status==='inprogress'?html:'';}
if(ufc&&game.status==='scheduled')prepareUfcPortraits($('#support'));
if(ufc&&game.status==='inprogress')prepareUfcPortraitHeat($('#support'));
statRotation.sync($('#support .stat-rotator'),{cycle:game?.status==='scheduled'&&config.mode!=='redzone',paused:previewPlaybackPaused()});
let played=false;
if(!scoreCue||!mountFootballCue(game,cueTdPlay,scoreCue))stopReplay=startSurfaceReplay($('#support'),{reducedMotion:reducedMotion(),onStateChange:active=>{
replayRunning=active;
if(active){played=true;return;}
if(!played||!['NFL','NCAAF'].includes(game.league))return;played=false;
setTimeout(()=>{if(surfaceGeneration!==replaySurfaceGeneration||shownGame?.id!==game.id)return;lastSignature='';lastSupportSignature='';lastFeaturedHtml='';render();},0);
}});
}
previewBackground.sync($('#support .matchup-preview'),game,{stale});
syncSurfaceBreak();
syncFootballCue();
}
document.addEventListener('load',e=>{
const img=e.target;
if(!(img instanceof HTMLImageElement))return;
if(img.classList.contains('score-takeover-headshot'))fitScorePortrait(img);
else if(img.classList.contains('ufc-finish-portrait'))img.parentElement.classList.add('portrait-ready');
},true);
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement){e.target.hidden=true;e.target.parentElement.classList.add('image-missing');}},true);
async function poll(){const started=Date.now();try{const res=await fetch('/api/state?display=1',{cache:'no-store',signal:AbortSignal.timeout(45000)});if(!res.ok)throw new Error();state=await res.json();failed=false;render();}catch{failed=true;if(!state){$('#dataBanner').hidden=false;$('#dataBanner').className='data-banner error';$('#dataBanner').textContent='SERVER UNREACHABLE · RETRYING';}render();}finally{setTimeout(poll,Math.max(250,5000-(Date.now()-started)))}}
setInterval(render,1000);poll();
