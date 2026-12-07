import {CardSelection,ownsSelection} from './card-selection.mjs';
import {manualIds} from './rotation.mjs';
import {isFavorite,favoriteLeagues,TEAM_LEAGUES} from './favorites.mjs';
import {upcomingGames,scheduleDate} from './schedule.mjs';

// Red Zone previews use the nearest Sunday in the configured local calendar,
// not UTC weekday or saved picks. Reuse schedule filtering/deduplication.
export function sundayPreviewGames(games,config,now){
  const options={...config,date:'',lookaheadDays:7,leagues:['NFL'],upcomingFavoritesOnly:false};
  const rows=upcomingGames(games,options,now).filter(game=>{
    if(game.selectedSnapshot)return false;
    const date=scheduleDate(game,options);
    if(new Date(date+'T12:00:00Z').getUTCDay()!==0)return false;
    const start=Date.parse(game.startsAt||'');
    return game.timeTbd||game.timeValid===false||!Number.isFinite(start)||start>=now;
  });
  const sunday=rows.length?scheduleDate(rows[0],options):null;
  return rows.filter(game=>scheduleDate(game,options)===sunday);
}
export const FAVORITE_LOOKAHEAD_DAYS=14;
const notCanceled=game=>!(/cancel|postpon|suspend|abandon/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`));
// Give each uncovered favorite its next scheduled matchup, in calendar
// order. A matchup can cover multiple favorites but occupies one slot.
export function nextFavoritePreviews(games,config,now,manualEntries=[],{stale=false,pendingSelected=[]}={}){
  if(stale||config.mode==='redzone'||!config.favorites?.length)return [];
  const selected=new Set(manualEntries.map(e=>e.gameId));
  const selectedGames=[...pendingSelected,...games.filter(game=>selected.has(game.id))];
  // While a selected live game warms up, keep its delay shell rather than
  // covering it with an automatic preview. Never expose the raw live frame.
  if(pendingSelected.some(game=>game.status==='inprogress'&&notCanceled(game)))return [];
  const active=selectedGames.filter(game=>['inprogress','scheduled'].includes(game.status)&&notCanceled(game));
  const uncovered=config.favorites.map(favorite=>({favorites:[favorite]}))
    .filter(favorite=>!active.some(game=>isFavorite(game,favorite)));
  if(!uncovered.length)return [];
  const candidates=games.filter(game=>TEAM_LEAGUES.includes(game.league)&&!game.selectedSnapshot&&!game.scoreboardStale&&!game.displayFrozen&&isFavorite(game,config));
  const upcoming=upcomingGames(candidates,{...config,date:'',lookaheadDays:FAVORITE_LOOKAHEAD_DAYS,leagues:favoriteLeagues(config),upcomingFavoritesOnly:false},now)
    .filter(game=>game.timeTbd||game.timeValid===false||!Number.isFinite(Date.parse(game.startsAt||''))||Date.parse(game.startsAt)>=now);
  const matched=new Set(uncovered.map(favorite=>upcoming.find(game=>isFavorite(game,favorite))).filter(Boolean));
  return upcoming.filter(game=>matched.has(game));
}
export class SelectionPool {
  constructor(){this.snapshots=new Map();this.cards=new Map();}
  prepare(config){const ids=new Set(manualIds(config));for(const id of this.snapshots.keys())if(!ids.has(id))this.snapshots.delete(id);for(const id of this.cards.keys())if(!ids.has(id))this.cards.delete(id);}
  resolve(games,config,now,{stale=false,pendingSelected=[]}={}){
    this.prepare(config);
    const manual=[];
    for(const id of manualIds(config)){
      if(!this.cards.has(id))this.cards.set(id,new CardSelection());
      let game=this.cards.get(id).select(games,id,now,this.snapshots.get(id),{stale});
      if(!game&&this.snapshots.has(id))game={...structuredClone(this.snapshots.get(id)),scoreboardStale:true,selectedSnapshot:true,selectionNote:'Selected game unavailable. Showing its last known snapshot.'};
      if(game){const index=games.findIndex(g=>g.id===game.id);if(index<0)games.push(game);else games[index]=game;this.snapshots.set(id,structuredClone(game));}
      manual.push({id,gameId:game?.id||null});
    }
    const live=config.mode==='redzone'?games.filter(g=>g.league==='NFL'&&g.status==='inprogress'&&!g.selectedSnapshot).map(g=>({id:g.id,gameId:g.id})):[];
    const previews=config.mode==='redzone'&&!live.length?sundayPreviewGames(games,config,now).map(g=>({id:g.id,gameId:g.id})):[];
    const favorites=nextFavoritePreviews(games,config,now,manual,{stale,pendingSelected});
    const entries=config.mode==='redzone'?(live.length?live:previews):[...manual,...favorites.map(game=>({id:game.id,gameId:game.id}))];
    return {mode:config.mode==='redzone'?'redzone':'manual',entries,manualEntries:manual,previewing:previews.length>0,waiting:config.mode==='redzone'&&!entries.length,stale};
  }
  restore(rows,ids){for(const row of rows||[])if(ids.includes(row.id)&&ownsSelection(row.game,row.id))this.snapshots.set(row.id,row.game);}
}
