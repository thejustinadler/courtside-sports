import {currentOffenseRedZone} from './field-status.mjs';
import {compareUfcBouts} from './schedule.mjs';
// Shared selection rules. Saved picks are user-owned; changing modes never
// destroys them. UFC cards occupy one outer slot and keep their own bout clock.
export const MAX_PICKS=32;
export function manualIds(config={}) {
  const ids=Array.isArray(config.selectedIds)?config.selectedIds:[];
  return [...new Set(ids.length?ids:config.selectedId?[config.selectedId]:[])].slice(0,MAX_PICKS);
}
export function scoringPriority(game,feed={},now=Date.now()) {
  if(game?.league!=='NFL')return 0;
  const threat=currentOffenseRedZone(game,feed,now);
  if(!threat)return 0;
  return threat.yardsToEndzone<=5?3:threat.yardsToEndzone<=10?2:1;
}
export function rotationEntries(feed,config) {
  if(Array.isArray(feed.rotation?.entries))return feed.rotation.entries;
  return manualIds(config).map(id=>({id,gameId:feed.games.find(g=>g.id===id||g.featuredForCard===id)?.id||null}));
}
// Apply priority only to the manually selected display pool, after the
// per-league playback delay. Don't write selections or change auto modes.
function manualDisplayPool(entries,games) {
  const eligible=entry=>games.get(entry.gameId);
  const live=entries.filter(entry=>{
    const game=eligible(entry);
    return game?.status==='inprogress'&&!game.selectedSnapshot&&!game.scoreboardStale;
  });
  if(live.length)return live;
  const upcoming=entries.filter(entry=>{
    const game=eligible(entry);
    return game?.status==='scheduled'&&!/cancel|postpon|suspend|abandon/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`);
  });
  // Retain existing finals/unavailable presentation when neither tier exists.
  return upcoming.length?upcoming:entries;
}
const footballLive=game=>['NFL','NCAAF'].includes(game?.league)&&game.status==='inprogress'&&!game.selectedSnapshot&&!game.displayFrozen&&!game.displayBuffering&&!game.scoreboardStale;
function manualFootballPriority(pool,games,selected,feed,now){
  const selectedIds=new Set(selected),eligible=new Map(),duplicates=new Set();
  for(const entry of pool){
    const game=games.get(entry.gameId);
    if(!selectedIds.has(entry.id)||!footballLive(game))continue;
    if(eligible.has(game.id)){duplicates.add(game.id);continue;}
    eligible.set(game.id,entry.id);
  }
  // An aliased/duplicated route must not count twice, bias the weights or
  // create an extra priority slot. Leave the existing ordinary pool intact.
  for(const id of duplicates)eligible.delete(id);
  if(eligible.size<2)return null;
  const footballIds=new Set(eligible.values()),threats=new Set([...eligible].filter(([id])=>currentOffenseRedZone(games.get(id),feed,now)).map(([,id])=>id));
  return threats.size?{footballIds,threats,weights:new Map(pool.map(e=>[e.id,threats.has(e.id)?2:1]))}:null;
}
// Group only scheduled-preview slots, across the whole lineup. Live/final,
// missing and other entries keep their original slots. Map insertion order
// preserves each sport's first appearance and each sport's matchup order.
// Never mutate saved picks, server entries or the current preview's clock.
export function groupPreviewEntries(entries,games) {
  const byId=new Map(games.map(game=>[game.id,game])),groups=new Map(),slots=[];
  entries.forEach((entry,index)=>{
    const game=byId.get(entry.gameId);
    if(game?.status!=='scheduled'||!['NFL','NHL','NCAAF','UFC','NBA','NCAAB','BOXING'].includes(game.league))return;
    if(!groups.has(game.league))groups.set(game.league,[]);
    groups.get(game.league).push(entry);slots.push(index);
  });
  if(groups.size<2)return entries;
  const ordered=[...groups.values()].flat(),result=[...entries];
  slots.forEach((index,i)=>{result[index]=ordered[i];});
  return result;
}
// A selected card remains one outer slot. Its scheduled preview pass has a
// fixed, bounded membership: refreshes can remove unsafe/missing bouts but
// cannot append forever or rewind the active bout. New bouts wait for next pass.
const MAX_CARD_PREVIEWS=64;
function cardPreviewGames(feed,entry){
  if(/^boxing-card:[\w-]+$/.test(entry?.id||'')){
    const card=entry.id.slice('boxing-card:'.length);
    const games=feed.games.filter(g=>g.league==='BOXING'&&g.eventId===card&&['scheduled','final'].includes(g.status)&&!g.scoreboardStale&&!g.selectedSnapshot).sort((a,b)=>a.boxingBilling-b.boxingBilling);
    return games.some(g=>g.id===entry.gameId)?games:null;
  }
  if(!/^ufc-card:[\w-]+$/.test(entry?.id||''))return null;
  const card=entry.id.slice(9),bouts=feed.games.filter(g=>g.league==='UFC'&&String(g.eventId)===card);
  if(feed.stale||bouts.length>MAX_CARD_PREVIEWS||bouts.some(g=>g.cardSelection?.activeFlow||g.status==='inprogress'||g.scoreboardStale||g.selectedSnapshot||g.displayFrozen||g.displayBuffering)||new Set(bouts.map(g=>g.id)).size!==bouts.length)return null;
  const scheduled=bouts.filter(g=>g.status==='scheduled'&&!g.statsStale&&!/cancel|postpon|suspend|abandon|delay/i.test(`${g.scheduleStatus||''} ${g.statusLabel||''}`)).sort((a,b)=>compareUfcBouts(a,b,{preview:true}));
  return scheduled.length&&scheduled.some(g=>g.id===entry.gameId)?scheduled:null;
}
// Preview-only lookahead uses the same manual pool and fixed card pass.
// It does not advance the rotation or fetch images for nonselected bouts.
export function nextScheduledBoxingPreview(feed,config,entryId,current,batch){
 if(config.mode==='redzone'||feed.stale||!entryId||current?.status!=='scheduled')return null;
 const games=new Map(feed.games.map(g=>[g.id,g]));
 const pool=groupPreviewEntries(manualDisplayPool(rotationEntries(feed,config).filter(e=>games.has(e.gameId)),games),feed.games);
 const index=pool.findIndex(e=>e.id===entryId);
 if(index<0||pool.some(e=>games.get(e.gameId)?.status==='inprogress'))return null;
 const entry=pool[index];
 let next;
 if(batch?.entryId===entryId&&batch.ids.includes(current.id)){
  const available=new Set((cardPreviewGames(feed,entry)||[]).map(g=>g.id));
  const nextId=batch.ids.slice(batch.ids.indexOf(current.id)+1).find(id=>available.has(id));
  if(nextId)next=games.get(nextId);
 }
 if(!next){
  const upcoming=pool[(index+1)%pool.length];
  const bouts=cardPreviewGames(feed,upcoming);
  next=bouts?.length>1?bouts[0]:games.get(upcoming.gameId);
 }
 return next?.league==='BOXING'&&next.status==='scheduled'&&next.id!==current.id&&!next.scoreboardStale&&!next.selectedSnapshot?next:null;
}
// The server's UFC card clock may offer another scheduled bout while the TV is
// paused or still showing its second preview page. Hold only that same card's
// visible, still-available scheduled bout until its page cycle is complete.
export function gateScheduledCardBout(feed,config,current,entryId,{previewComplete}={}) {
  if(previewComplete!==false||current?.league!=='UFC'||current.status!=='scheduled'||config.mode==='redzone'||!/^ufc-card:[\w-]+$/.test(entryId||'')||`ufc-card:${current.eventId}`!==entryId)return feed;
  if(!manualIds(config).includes(entryId))return feed;
  const entry=feed.rotation?.entries?.find(e=>e.id===entryId),visible=feed.games.find(g=>g.id===current.id),offered=feed.games.find(g=>g.id===entry?.gameId);
  if(offered?.cardSelection?.activeFlow)return feed;
  if(!entry||entry.gameId===current.id||visible?.status!=='scheduled'||offered?.status!=='scheduled'||offered.league!=='UFC'||`ufc-card:${offered.eventId}`!==entryId)return feed;
  return {...feed,rotation:{...feed.rotation,entries:feed.rotation.entries.map(e=>e.id===entryId?{...e,gameId:current.id}:e)}};
}
export class GameRotation {
  constructor(){this.key=null;this.current=null;this.since=0;this.turn=0;this.last=new Map();this.credit=new Map();this.paused=false;this.parkedAt=null;this.cardPreview=null;this.betweenCard=null;this.activeBout=null;}
  choose(feed,config,{now=Date.now(),blocked=false,paused=false,parked=false,previewComplete}={}){
    const mode=config.mode==='redzone'?'redzone':'manual',entries=rotationEntries(feed,config);
    const key=JSON.stringify([mode,mode==='manual'?manualIds(config):[],mode==='redzone'&&Boolean(feed.rotation?.previewing)]);
    if(key!==this.key){this.key=key;this.current=null;this.since=now;this.turn=0;this.last.clear();this.credit.clear();this.parkedAt=null;this.cardPreview=null;this.betweenCard=null;this.activeBout=null;}
    const games=new Map(feed.games.map(g=>[g.id,g]));
    const resolved=entries.filter(e=>e.gameId&&games.has(e.gameId));
    const preferred=mode==='manual'?manualDisplayPool(resolved,games):resolved;
    const pool=mode==='redzone'?preferred:groupPreviewEntries(preferred,feed.games);
    const ids=new Set(pool.map(e=>e.id));for(const id of this.credit.keys())if(!ids.has(id)){this.credit.delete(id);this.last.delete(id);}
    if(parked){if(this.parkedAt===null)this.parkedAt=now;}
    else if(this.parkedAt!==null){this.since+=Math.max(0,now-this.parkedAt);this.parkedAt=null;}
    // Hidden tabs and menu interruptions do not accumulate catch-up switches.
    if(!parked&&(paused||this.paused)){this.since=now;this.paused=paused;}
    let current=pool.find(e=>e.id===this.current);
    const cardGame=current&&feed.games.find(g=>g.id===current.gameId),cardFlow=cardGame?.cardSelection;
    if(mode==='manual'&&current?.id===`ufc-card:${cardGame?.eventId}`&&cardFlow?.activeFlow&&cardFlow.mode==='live'){
      const changed=this.activeBout?.entryId===current.id&&this.activeBout.gameId!==cardGame.id;
      if(changed){
        this.cardPreview=null;
        // A result arriving near the outer dwell boundary still gets its full
        // reveal, then the new live bout gets a normal dwell of its own.
        if(!blocked&&!paused&&!parked){this.activeBout={entryId:current.id,gameId:cardGame.id};this.since=now;}
        return current;
      }
      this.activeBout={entryId:current.id,gameId:cardGame.id};
    }
    if(mode==='manual'&&current?.id===`ufc-card:${cardGame?.eventId}`&&cardFlow?.activeFlow&&['between','snapshot','waiting'].includes(cardFlow.mode)){
      this.cardPreview=null;this.betweenCard=current.id;this.since=now;return current;
    }
    if(this.betweenCard){
      const resumed=current?.id===this.betweenCard&&cardGame?.status==='inprogress';this.betweenCard=null;
      if(resumed){this.cardPreview=null;this.since=now;return current;}
    }
    if(this.cardPreview){
      const batch=this.cardPreview,available=mode!=='redzone'&&current?.id===batch.entryId?cardPreviewGames(feed,current):null;
      const visible=available?.find(g=>g.id===batch.gameId);
      if(!visible){
        this.cardPreview=null; // Missing/current stale or removed pick: use the existing offered entry.
        if(current?.id===batch.entryId&&feed.games.some(g=>g.id===current.gameId&&g.status==='inprogress')){this.since=now;return current;}
      }
      else{
        current={...current,gameId:batch.gameId};
        if(blocked||paused||parked||previewComplete!==true)return current;
        const next=batch.ids.slice(batch.ids.indexOf(batch.gameId)+1).find(id=>available.some(g=>g.id===id));
        if(next){batch.gameId=next;this.since=now;return {...current,gameId:next};}
        this.cardPreview=null; // Entire eligible pass is complete; advance the outer lineup below.
      }
    }
    if(!pool.length){this.current=null;this.since=now;return null;}
    // Acquire a newly relevant scoring threat promptly, but never interrupt a
    // replay or flicker between sources. Ordinary fairness turns get at least
    // ten seconds; multiple threats still share full normal dwell intervals.
    const manualPriority=mode==='manual'&&(!config.mode||config.mode==='manual')?manualFootballPriority(pool,games,manualIds(config),feed,now):null;
    const weights=mode==='redzone'?new Map(pool.map(e=>[e.id,1+scoringPriority(games.get(e.gameId),feed,now)])):manualPriority?.weights??null;
    if(mode==='manual'&&!manualPriority)this.credit.clear();
    const acquire=current&&weights?.get(current.id)===1&&now-this.since>=10000&&
      (mode==='redzone'?[...weights.values()].some(w=>w>1):manualPriority?.footballIds.has(current.id));
    const preview=current&&mode!=='redzone'&&feed.games.some(g=>g.id===current.gameId&&g.status==='scheduled')&&typeof previewComplete==='boolean';
    if(current&&(blocked||paused||parked||(preview?!previewComplete:!acquire&&now-this.since<(config.rotateSeconds||30)*1000)))return current;
    if(!current&&blocked&&this.current)return {id:this.current,gameId:null,hold:true};
    let next;
    if(!weights)next=current?pool[(pool.findIndex(e=>e.id===current.id)+1)%pool.length]:pool[0];
    else{
      // Smooth weighted round robin, with a strict two-round fairness cap.
      // Equal/missing/stale positions reduce to ordinary fair rotation.
      for(const e of pool)this.credit.set(e.id,(this.credit.get(e.id)||0)+weights.get(e.id));
      // A threat may receive another full dwell without a visual switch.
      // This also matters when just two football games are selected.
      const available=pool;
      const candidates=acquire?pool.filter(e=>weights.get(e.id)>1):pool;
      const overdue=manualPriority&&acquire?[]:available.filter(e=>this.turn-(this.last.get(e.id)??-1)>=pool.length*2);
      // Manual acquisition is only between selected football games. Mixed
      // sports keep full dwell and can still receive an overdue fairness turn.
      const eligible=manualPriority&&(!current||acquire)&&!overdue.length
        ?candidates.filter(e=>manualPriority.threats.has(e.id)):candidates;
      next=(overdue.length?overdue.sort((a,b)=>(this.last.get(a.id)??-1)-(this.last.get(b.id)??-1)):eligible.sort((a,b)=>(this.credit.get(b.id)||0)-(this.credit.get(a.id)||0)))[0];
      this.credit.set(next.id,(this.credit.get(next.id)||0)-[...weights.values()].reduce((a,b)=>a+b,0));
    }
    this.current=next.id;this.since=now;if(parked)this.parkedAt=now;this.last.set(next.id,this.turn++);
    const active=feed.games.find(g=>g.id===next.gameId);
    this.activeBout=active?.cardSelection?.activeFlow&&active.status==='inprogress'?{entryId:next.id,gameId:active.id}:null;
    const bouts=mode!=='redzone'?cardPreviewGames(feed,next):null;
    if(bouts?.length>1){this.cardPreview={entryId:next.id,ids:bouts.map(g=>g.id),gameId:bouts[0].id};return {...next,gameId:bouts[0].id};}
    return next;
  }
}
