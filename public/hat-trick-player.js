import {renderHatTrick,verifiedHatTrick,HAT_TRICK_DURATION_MS} from '/hat-trick.mjs';
import {celebrationIsCurrent} from '/live-events.mjs';
export class HatTrickSurfacePlayer{
 constructor({now=()=>Date.now(),schedule=(...args)=>globalThis.setTimeout(...args),cancel=id=>globalThis.clearTimeout(id),onFinish=()=>{}}={}){this.now=now;this.schedule=schedule;this.cancel=cancel;this.onFinish=onFinish;this.active=null;this.node=null;this.timer=null;this.seen=new Set();}
 stop(){this.cancel(this.timer);this.timer=null;this.node?.remove();this.node=null;this.active=null;}
 start(item,viewKey){
  const proof=verifiedHatTrick(item?.event,item?.game);if(!proof||this.seen.has(proof.key)||!renderHatTrick(item.event,item.game))return false;
  this.stop();this.seen.add(proof.key);if(this.seen.size>256)this.seen=new Set([...this.seen].slice(-128));
  this.active={item,viewKey,started:this.now()};this.timer=this.schedule(()=>{this.stop();this.onFinish();},HAT_TRICK_DURATION_MS);return true;
 }
 sync(root,game,{fresh=true,enabled=true,visible=true,viewKey=''}={}){
  if(!this.active)return;
  const elapsed=this.now()-this.active.started,proof=verifiedHatTrick(this.active.item.event,game);
  if(!fresh||!enabled||!visible||elapsed<0||elapsed>=HAT_TRICK_DURATION_MS||viewKey!==this.active.viewKey||!proof||JSON.stringify(proof)!==JSON.stringify(this.active.item.event.hatTrick)||!celebrationIsCurrent(this.active.item,game)){this.stop();return;}
  const svg=root?.querySelector?.('.hockey-rink-plane');if(!svg){this.stop();return;}
  if(this.node?.parentNode!==svg){this.node?.remove();svg.insertAdjacentHTML('beforeend',renderHatTrick(this.active.item.event,game));this.node=svg.querySelector('[data-hat-trick]');if(this.node)this.node.style.setProperty('--hat-elapsed',`-${Math.round(elapsed)}ms`);}
 }
}
