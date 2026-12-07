import {scheduleCards,scheduleDate,scheduleWindow,upcomingScrollGames,orderLiveUfcGames} from './schedule.mjs';
// Upcoming is its own TV-only filter. Never narrow game selection or feed coverage.
export function displayRows(games,config,selectedId,now=Date.now()) {
  const enabled=(games||[]).filter(g=>(config.liveLeagues??config.leagues??[]).includes(g.league));
  const seen=new Set();
  const live=orderLiveUfcGames(enabled.filter(g=>g.status==='inprogress'&&!g.selectedSnapshot&&g.id!==selectedId&&!seen.has(g.id)&&seen.add(g.id)));
  // NFL Today retains its existing local-calendar rule independently of the
  // ordinary Upcoming selector, including when all Upcoming sports are off.
  const options=config.mode==='redzone'
    ? {...config,date:'',lookaheadDays:3,leagues:['NFL'],upcomingFavoritesOnly:false}
    : {...config,date:'',lookaheadDays:3,timeZone:'America/Toronto',leagues:config.upcomingLeagues??['NFL','NHL','UFC'],upcomingFavoritesOnly:false};
  const upcoming=config.mode==='redzone'?scheduleCards((games||[]).filter(g=>!g.selectedSnapshot),options,now).flatMap(row=>
    row.league==='UFC'?row.games.map(game=>({...game,upcomingCard:{id:row.id,title:row.cardTitle||'UFC fight card',boutCount:row.games.length}})):row.games):upcomingScrollGames(games,options.leagues,now);
  if(config.mode==='redzone'){const today=scheduleWindow(options,now).startDate;return {live,upcoming:upcoming.filter(g=>scheduleDate(g,options)===today)};}
  return {live,upcoming};
}
// Must receive the delayed display feed, never the raw controller feed. Empty
// or partially failed coverage is not evidence that no live games exist.
export function gameScrollRows(games,config,feed={},now=Date.now()) {
  const scroll=config.gameScroll||{mode:config.showUpcomingGames===false?'live':'auto',liveLeagues:config.liveLeagues??config.leagues??[],upcomingLeagues:config.upcomingLeagues??['NFL','NHL','UFC'],paused:false};
  const result=(kind,label,rows=[],extra={})=>({kind,label,games:rows,paused:scroll.paused,...extra});
  if(scroll.mode==='off')return result('off','Game Scroll');
  const seen=new Set();
  const live=orderLiveUfcGames((games||[]).filter(g=>scroll.liveLeagues.includes(g.league)&&g.status==='inprogress'&&!g.selectedSnapshot&&!seen.has(g.league+':'+g.id)&&seen.add(g.league+':'+g.id)));
  if(scroll.mode!=='upcoming'&&live.length)return result('live','Live Now',live,{stale:live.some(g=>scoreboardIsStale(g,feed,now))});
  const uncertain=()=>{
    if(!scroll.liveLeagues.length)return false;
    // A cold/delayed response may expose any of these signals independently.
    // Unscoped flags and IDs cannot establish which league is safe, so fail
    // closed. Identity-only shells can narrow uncertainty when league is known.
    const shells=Array.isArray(feed.delayBufferingGames)?feed.delayBufferingGames:[];
    const buffering=feed.delayBuffering===true||(feed.delayBufferingIds||[]).length>0||shells.some(game=>!game?.league||scroll.liveLeagues.includes(game.league));
    if(feed.stale||feed.status==='unavailable'||buffering)return true;
    if(feed.provider==='sample')return false;
    if(scoreboardIsStale(null,feed,now))return true;
    if(feed.provider==='espn')return scroll.liveLeagues.some(league=>{
      const source=(feed.sources||[]).find(s=>s.league===league);
      return !source||source.stale||source.error||!source.requestedDates||source.successfulDates<source.requestedDates||scoreboardIsStale(null,{...feed,fetchedAt:source.fetchedAt},now);
    });
    return feed.status==='partial'||Boolean(feed.errors?.length);
  };
  if(scroll.mode==='live')return uncertain()?result('unavailable','Live Now',[],{message:'Waiting for verified live coverage'}):result('live','Live Now',[],{message:'No live games'});
  if(scroll.mode==='auto'&&uncertain())return result('unavailable','Game Scroll',[],{message:'Waiting for verified live coverage'});
  const upcoming=upcomingScrollGames(games,scroll.upcomingLeagues,now);
  return result('upcoming','Upcoming',upcoming,{stale:Boolean(feed.stale),message:upcoming.length?'':'No upcoming games in the selected sports’ windows'});
}
export function scoreboardIsStale(game,feed,now=Date.now()) {
  if(game?.boxingCurated===true&&game.league==='BOXING')return Boolean(game.scoreboardStale||game.selectedSnapshot);
  if(feed?.stale||game?.scoreboardStale)return true;
  if(feed?.provider==='sample')return false;
  const stamp=game?.scoreboardFetchedAt||feed?.fetchedAt;
  const age=stamp?now-Date.parse(stamp)-Math.min(120,Math.max(0,game?.displayDelaySeconds||0))*1000:Infinity;
  const limit=feed?.provider==='espn'?Math.max(90000,(game?.scoreboardRefreshSeconds||30)*3000):600000;
  return !Number.isFinite(age)||age<0||age>limit;
}
// Only explicit source chronology is useful here. IDs, correction timestamps,
// array indexes and the countdown game clock are not chronological evidence.
const playKey=value=>(typeof value==='string'&&value!==''||typeof value==='number'&&Number.isFinite(value))?String(value):null;
const sequence=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
const timestamp=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
// No playback on initial load, selection, stale/hidden recovery, disabled state,
// or same-ID corrections. A poll yields at most its current play, never a queue.
export class DisplayUpdateTracker {
  constructor(){this.reset();}
  reset(){this.previous=null;this.seen=new Set();this.highSequence=null;this.highTimestamp=null;}
  observe(game,{fresh=true,enabled=true,visible=true,now=Date.now()}={}) {
    if(!game){this.reset();return false;}
    if(this.previous?.id!==game.id||this.previous?.league!==game.league)this.reset();
    const previous=this.previous;
    const plays=game.liveDetails?.plays||game.plays||[];
    const playId=playKey(game.liveDetails?.latestPlayId)||playKey(plays[0]?.id);
    // A correction can replace a record without changing its source identity.
    const latest=plays.find(p=>playKey(p.id)===playId);
    const nextSequence=sequence(latest?.sourceSequence),nextTimestamp=timestamp(latest?.sourceTimestamp);
    const unseen=Boolean(playId&&!this.seen.has(playId));
    const ids=new Set(plays.map(p=>playKey(p.id)).filter(Boolean));
    if(playId)ids.add(playId);
    let advances=true;
    if(nextSequence!==null&&this.highSequence!==null)advances=nextSequence>this.highSequence;
    else if(nextTimestamp!==null&&this.highTimestamp!==null)advances=nextTimestamp>this.highTimestamp;
    else if(nextSequence!==null||nextTimestamp!==null||this.highSequence!==null||this.highTimestamp!==null)advances=false;
    else if(previous?.ids.size>1&&ids.size>1)advances=[...ids].some(id=>previous.ids.has(id));
    // Preserve the watermark through rollback, stale and disabled snapshots.
    if(nextSequence!==null)this.highSequence=Math.max(this.highSequence??nextSequence,nextSequence);
    if(nextTimestamp!==null)this.highTimestamp=Math.max(this.highTimestamp??nextTimestamp,nextTimestamp);
    for(const id of ids)this.seen.add(id);
    const signature=game.league==='UFC'?JSON.stringify([game.period,game.status,game.stats]):playId;
    const ready=Boolean(fresh&&enabled&&visible&&!game.sample);
    this.previous={id:game.id,league:game.league,signature,ids,fresh:ready,now,status:game.status};
    if(!ready||!previous?.fresh||previous.status!=='inprogress'||game.status!=='inprogress'||!Number.isFinite(now)||!Number.isFinite(previous.now)||now-previous.now>90000||now<previous.now||!signature||!previous.signature)return false;
    return previous.signature!==signature&&(game.league==='UFC'||unseen&&advances);
  }
}
