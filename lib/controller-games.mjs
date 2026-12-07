import {isRankedBasketball} from './basketball.mjs';
import {isFavorite} from './favorites.mjs';
import {scheduleDate,scheduleWindow} from './schedule.mjs';

// Controller previews include today through ten local calendar days away.
// This window expands acquisition only; TV/favorites windows remain unchanged.
export function controllerUfcWindow(config={},now=Date.now()){
  const window=scheduleWindow({...config,date:'',lookaheadDays:14},now);
  const days=window.days.slice(0,11);
  return {...window,days,endDate:days.at(-1)};
}
export const CONTROLLER_FINAL_MS=15*60*1000;
export const controllerBlocked=game=>/cancel|postpon|suspend|abandon/i.test(`${game?.status||''} ${game?.scheduleStatus||''} ${game?.statusLabel||''}`);
export const controllerPickId=game=>['UFC','BOXING'].includes(game?.league)&&game.eventId?`${game.league.toLowerCase()}-card:${game.eventId}`:game?.id;
export function controllerOccurrence(games){
  return JSON.stringify(games.map(g=>[g.id,g.league,g.eventId??null,g.competitionId??null,g.startsAt??null,g.cardStartsAt??null,(g.teams||[]).map(t=>t.id??null).sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
const FRESH_SCHEDULE_MS=20*60*1000;
const fresh=(stamp,now)=>{
  const time=Date.parse(stamp||'');
  return Number.isFinite(time)&&time<=now+60000&&now-time<=FRESH_SCHEDULE_MS;
};
const finalForDay=game=>/cancel|postpon|abandon/i.test(`${game.status} ${game.scheduleStatus||''} ${game.statusLabel||''}`)
  ||game.status==='final'&&game.completionConfirmed===true
    &&!(/suspend/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`))
    &&!(game.league==='UFC'&&(game.cardCompletion?.incomplete||game.cardCompletion?.confirmed===false));
function nextSlate(games,config,window,now,{feed,enabledLeagues}){
  const today=window.startDate,tomorrow=window.days[1],enabled=new Set(enabledLeagues??config.leagues??[]);
  // Search, favorites and individual picker filters must never turn a live
  // slate into an empty one. A missing/incomplete scoreboard cannot prove it.
  if(!enabled.size||!feed||feed.stale||feed.sourceDatePinned||!feed.scheduleWindow?.days?.includes(today)||!feed.scheduleWindow.days.includes(tomorrow))return today;
  if(feed.provider!=='sample'){
    if(feed.provider!=='espn'||![...enabled].every(league=>feed.sources?.some(source=>source.league===league&&!source.stale&&!source.error&&fresh(source.fetchedAt,now)&&Number.isInteger(source.requestedDates)&&source.requestedDates>0&&source.successfulDates===source.requestedDates)))return today;
  }
  for(const g of games){
    if(g.selectedSnapshot||!enabled.has(g.league))continue;
    const date=scheduleDate(g,config);
    // Late games remain current across midnight. An undated, unfinished row
    // may belong to today, so do not claim the day is done.
    if(g.status==='inprogress'&&!finalForDay(g))return today;
    if(date!==today&&(date||finalForDay(g)))continue;
    if(g.scoreboardStale||(!g.sample&&feed.provider==='espn'&&!fresh(g.scoreboardFetchedAt,now))||!finalForDay(g))return today;
  }
  return tomorrow;
}
// This is a controller projection only. Never prune feed.games or saved picks.
export function controllerGameList(games,config={},finished=[],now=Date.now(),options={}){
  const window=scheduleWindow({...config,date:'',lookaheadDays:3},now),groups=new Map(),ufcWindow=controllerUfcWindow(config,now);
  for(const game of games||[]){const id=controllerPickId(game);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(game);}
  const endings=new Map((Array.isArray(finished)?finished:[]).map(row=>[row.id,row]));
  const upcomingDate=nextSlate(games||[],config,window,now,options);
  return {date:window.startDate,upcomingDate,timeZone:window.timeZone,ufcEndDate:ufcWindow.endDate,games:(games||[]).slice().sort((a,b)=>{
    if(a.league!=='NCAAB'&&b.league!=='NCAAB')return 0;
    const priority=g=>g.league==='NCAAB'?(isFavorite(g,config)?3:isRankedBasketball(g)?2:0):1;
    return priority(b)-priority(a);
  }).filter(game=>{
    if(controllerBlocked(game)||game.selectedSnapshot)return false;
    if(game.status==='inprogress')return true;
    if(game.status==='scheduled'){const date=scheduleDate(game,config);return ['UFC','BOXING'].includes(game.league)?Boolean(date&&date>=window.startDate&&date<=ufcWindow.endDate):date===upcomingDate;}
    if(game.status!=='final'||game.completionConfirmed!==true)return false;
    const id=controllerPickId(game),ending=endings.get(id);
    return Boolean(ending&&ending.occurrence===controllerOccurrence(groups.get(id))&&Number.isSafeInteger(ending.finalSeenAt)&&ending.finalSeenAt<=now&&now-ending.finalSeenAt<CONTROLLER_FINAL_MS);
  })};
}
