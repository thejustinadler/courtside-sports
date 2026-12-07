import {FinishedSelection} from './finished-selection.mjs';
import {CONTROLLER_FINAL_MS,controllerBlocked,controllerPickId,controllerOccurrence} from './controller-games.mjs';

const FRESH_MS=90000;
const fresh=(g,now)=>{
  const at=Date.parse(g.scoreboardFetchedAt||'');
  return !g.sample&&!g.scoreboardStale&&!g.selectedSnapshot&&!g.displayFrozen&&Number.isFinite(at)&&at<=now&&now-at<=FRESH_MS;
};
// Reuse the existing completion observer, including its full UFC card/roster
// checks. Its five-minute removal output is deliberately ignored. These isolated
// observers never receive or alter the user's real configuration or selections.
export class ControllerFinishTimes{
  constructor(){this.rows=new Map();this.lastNow=null;}
  observe(feed,now){
    if(!Number.isSafeInteger(now)||now<0)return;
    if(this.lastNow!==null&&now<this.lastNow)this.rows.clear();this.lastNow=now;
    if(feed?.stale)return;
    const groups=new Map();
    for(const game of feed?.games||[]){const id=controllerPickId(game);if(!id)continue;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(game);}
    for(const [id,games] of groups){
      const occurrence=controllerOccurrence(games),old=this.rows.get(id);
      let row=old?.occurrence===occurrence?old:null;
      if(old&&!row)this.rows.delete(id);
      const current=games.filter(g=>fresh(g,now)&&!controllerBlocked(g));
      if(games.length&&games.every(g=>fresh(g,now)&&controllerBlocked(g))){this.rows.delete(id);continue;}
      if(!current.length)continue;
      if(!row){row={id,occurrence,tracker:new FinishedSelection(),lastLiveAt:null,seenAt:now};this.rows.set(id,row);}
      row.seenAt=now;
      const live=current.some(g=>g.status==='inprogress');
      if(live)row.lastLiveAt=Math.max(...current.filter(g=>g.status==='inprogress').map(g=>Date.parse(g.scoreboardFetchedAt)));
      const prior=row.tracker.serialize()[0];
      // A fresh fetch of an already-final old game is not proof it just ended.
      // A first observed transition needs recent live evidence. Once started,
      // completion time survives polling gaps and controller page reloads.
      if(prior?.finalSeenAt==null&&(row.lastLiveAt===null||now-row.lastLiveAt>FRESH_MS))continue;
      row.tracker.observe({games},{games},{autoRemoveFinished:true,selectedIds:[id],selectedId:id},now);
    }
    for(const [id,row] of this.rows)if(now-row.seenAt>2*86400000)this.rows.delete(id);
    while(this.rows.size>1024)this.rows.delete(this.rows.keys().next().value);
  }
  snapshot(now){
    return [...this.rows.values()].flatMap(row=>{
      const finalSeenAt=row.tracker.serialize()[0]?.finalSeenAt;
      return Number.isSafeInteger(finalSeenAt)&&finalSeenAt<=now&&now-finalSeenAt<CONTROLLER_FINAL_MS?[{id:row.id,occurrence:row.occurrence,finalSeenAt}]:[];
    });
  }
}
