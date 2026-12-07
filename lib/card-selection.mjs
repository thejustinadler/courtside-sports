import {boxingFeatured} from './boxing.mjs';
import {compareUfcBouts} from './schedule.mjs';
import {ufcBoutIdentity} from './ufc-winner.mjs';
// Card IDs belong to the user's selection; bout IDs belong to the server's
// current presentation. Never turn a source outage into an automatic switch.
export const CARD_ROTATE_MS=20000, RESULT_HOLD_MS=15000;
export const cardId=game=>['UFC','BOXING'].includes(game?.league)&&game.eventId?`${game.league.toLowerCase()}-card:${game.eventId}`:null;
export const isCardId=id=>typeof id==='string'&&/^(?:ufc|boxing)-card:[\w-]+$/.test(id);
export const ownsSelection=(game,id)=>Boolean(game&&(game.id===id||cardId(game)===id));
const cancelled=g=>/cancel|abandon/i.test(`${g.scheduleStatus||''} ${g.statusLabel||''}`);
const finished=g=>g?.status==='final'&&g.completionConfirmed===true&&!/postpon|suspend|delay/i.test(`${g.scheduleStatus||''} ${g.statusLabel||''}`);
// Only the provider's identity-checked chronological order and complete card
// inventory can identify the next bout. Billing order, IDs and start times cannot.
export function activeCardPlan(bouts){
  if(!bouts.length||bouts.length>64||bouts.some(g=>!ufcBoutIdentity(g)||!Number.isSafeInteger(g.ufcBoutOrder)||g.ufcBoutOrder<0))return null;
  const ids=bouts.map(g=>g.competitionId).sort(),orders=bouts.map(g=>g.ufcBoutOrder);
  if(new Set(ids).size!==ids.length||new Set(orders).size!==orders.length)return null;
  if(bouts.some(g=>g.cardCompletion?.incomplete!==false||JSON.stringify([...(g.cardCompletion?.boutIds||[])].sort())!==JSON.stringify(ids)))return null;
  const ordered=[...bouts].sort((a,b)=>a.ufcBoutOrder-b.ufcBoutOrder),remaining=ordered.filter(g=>!finished(g)&&!cancelled(g));
  if(!remaining.length)return bouts.every(g=>g.cardCompletion.confirmed===true)?{mode:'complete'}:null;
  if(remaining.some(g=>g.status!=='scheduled'||/postpon|suspend|delay/i.test(`${g.scheduleStatus||''} ${g.statusLabel||''}`)))return null;
  const next=remaining[0];
  // A later completed fight with an earlier unresolved one is an ambiguous order.
  if(ordered.some(g=>finished(g)&&g.ufcBoutOrder>next.ufcBoutOrder))return null;
  return ordered.some(finished)?{mode:'between',game:next}:null;
}
export class CardSelection {
  constructor(){this.id=null;this.statuses=new Map();this.current=null;this.since=0;this.hold=null;this.active=false;this.lastActive=null;}
  select(games,id,now,pinned=null,{stale=false}={}){
    if(this.id!==id){this.id=id;this.statuses.clear();this.current=null;this.since=now;this.hold=null;this.active=false;this.lastActive=null;}
    if(typeof id==='string'&&id.startsWith('boxing-card:')){
      const bouts=games.filter(g=>cardId(g)===id).sort((a,b)=>a.boxingBilling-b.boxingBilling);
      const game=boxingFeatured({games:bouts},{now,since:this.since});
      return game?{...game,featuredForCard:id,cardSelection:{id,title:game.cardTitle,total:bouts.length}}:null;
    }
    if(!isCardId(id))return games.find(g=>g.id===id)||null;
    const bouts=games.filter(g=>cardId(g)===id).sort((a,b)=>compareUfcBouts(a,b,{preview:true}));
    for(const g of bouts){delete g.featuredForCard;delete g.cardSelection;}
    const prior=bouts.find(g=>g.id===this.current)||pinned;
    const live=bouts.find(g=>g.status==='inprogress');
    this.active ||= Boolean(live||bouts.some(finished)&&bouts.some(g=>g.status==='scheduled'&&!cancelled(g))||pinned?.cardSelection?.activeFlow);
    if(this.active){
      const unsafe=stale||!bouts.length||bouts.some(g=>g.scoreboardStale||g.selectedSnapshot||g.displayFrozen||g.displayBuffering)||bouts.filter(g=>g.status==='inprogress').length>1;
      const plan=!unsafe&&(live&&live.teams?.length===2&&live.teams.every(t=>typeof t.id==='string'&&t.id)&&live.teams[0].id!==live.teams[1].id?{mode:'live',game:live}:activeCardPlan(bouts));
      if(plan?.game){
        const selected=plan.game;this.current=selected.id;this.since=now;this.hold=null;
        selected.featuredForCard=id;selected.cardSelection={id,title:selected.cardTitle||'UFC fight card',mode:plan.mode,activeFlow:true};
        this.lastActive=structuredClone(selected);return selected;
      }
      if(plan?.mode!=='complete'){
        if(!unsafe&&prior?.status==='final'&&this.lastActive&&prior.eventId===this.lastActive.eventId&&prior.competitionId===this.lastActive.competitionId&&JSON.stringify(prior.teams.map(t=>t.id).sort())===JSON.stringify(this.lastActive.teams.map(t=>t.id).sort())){
          prior.featuredForCard=id;prior.cardSelection={id,title:prior.cardTitle||'UFC fight card',mode:'waiting',activeFlow:true};
          this.lastActive=structuredClone(prior);return prior;
        }
        // Incomplete order/status is not permission to guess another opponent.
        const saved=(prior?.displayFrozen?prior:null)||this.lastActive||(ownsSelection(pinned,id)?pinned:prior)||bouts.find(g=>g.displayFrozen)||bouts.find(finished);
        return saved?{...structuredClone(saved),featuredForCard:id,cardSelection:{id,title:saved.cardTitle||'UFC fight card',mode:'snapshot',activeFlow:true},scoreboardStale:true,selectedSnapshot:true,selectionNote:'Waiting for the selected card to confirm the next bout.'}:null;
      }
      this.active=false;this.lastActive=null;this.hold=null; // Verified card completion resumes normal result/outer rotation.
    }
    // A missing previously featured bout is not proof of a replacement or result.
    // A fresh explicitly live bout on this same card is sufficient to take over.
    if(!bouts.length||bouts.some(g=>g.scoreboardStale)||(!live&&(this.current||pinned?.id)&&!bouts.some(g=>g.id===(this.current||pinned?.id)))){
      const saved=ownsSelection(pinned,id)?pinned:prior;
      return saved?{...structuredClone(saved),featuredForCard:id,cardSelection:{id,title:saved.cardTitle||'UFC fight card',mode:'snapshot'},scoreboardStale:true,selectedSnapshot:true,selectionNote:'Selected card source is unavailable. Showing the last featured bout snapshot.'}:null;
    }
    const newlyFinal=bouts.filter(g=>g.status==='final'&&this.statuses.has(g.id)&&this.statuses.get(g.id)!=='final');
    for(const g of bouts)this.statuses.set(g.id,g.status);
    if(newlyFinal.length&&!live){const result=newlyFinal.find(g=>g.id===this.current)||newlyFinal[0];this.hold={id:result.id,until:now+RESULT_HOLD_MS};}
    if(live)this.hold=null;
    if(this.hold&&now>=this.hold.until)this.hold=null;
    const remaining=bouts.filter(g=>g.status!=='final');
    const pool=remaining.length?remaining:bouts;
    let selected=live||(this.hold&&bouts.find(g=>g.id===this.hold.id));
    if(!selected){
      const index=pool.findIndex(g=>g.id===this.current);
      selected=index<0?pool[0]:pool[(index+Math.floor(Math.max(0,now-this.since)/CARD_ROTATE_MS))%pool.length];
      if(now-this.since>=CARD_ROTATE_MS)this.since=now;
    }
    if(selected.id!==this.current){this.current=selected.id;this.since=now;}
    selected.featuredForCard=id;
    selected.cardSelection={id,title:selected.cardTitle||'UFC fight card',mode:live?'live':this.hold?'result':remaining.length?'remaining':'results',position:bouts.indexOf(selected)+1,total:bouts.length,remaining:remaining.length,rotateSeconds:CARD_ROTATE_MS/1000,holdUntil:this.hold?new Date(this.hold.until).toISOString():null};
    return selected;
  }
}
