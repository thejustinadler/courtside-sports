import {renderTeamFinalSurface,TEAM_FINAL_SURFACE_DURATION_MS} from '/team-final.mjs';
import {celebrationIsCurrent} from '/live-events.mjs';
// Starts only after the watched game's winner overlay completes naturally.
// Decorative group inserted into the existing SVG; no duplicate field or rink.
export class TeamFinalSurfacePlayer{
  constructor({now=()=>Date.now()}={}){this.now=now;this.active=null;this.node=null;this.seen=new Set();}
  stop(){this.node?.remove();this.node=null;this.active=null;}
  start(item,viewKey){
    if(!item||!renderTeamFinalSurface(item.event,item.game)||this.seen.has(item.event.key))return false;
    this.stop();this.seen.add(item.event.key);if(this.seen.size>128)this.seen=new Set([...this.seen].slice(-64));
    this.active={item,viewKey,started:this.now()};return true;
  }
  sync(root,game,{fresh=true,enabled=true,visible=true,viewKey=''}={}){
    if(!this.active)return;
    const elapsed=this.now()-this.active.started;
    if(!fresh||!enabled||!visible||game?.statsStale||game?.scoreboardStale||game?.displayFrozen||elapsed<0||elapsed>=TEAM_FINAL_SURFACE_DURATION_MS||viewKey!==this.active.viewKey||!celebrationIsCurrent(this.active.item,game)){this.stop();return;}
    const svg=root?.querySelector?.(game.league==='NHL'?'.hockey-rink-plane':'.football-field-plane');
    if(!svg){this.stop();return;}
    if(this.node?.parentNode!==svg){
      this.node?.remove();svg.insertAdjacentHTML('beforeend',renderTeamFinalSurface(this.active.item.event,game));this.node=svg.querySelector('[data-team-final]');
      if(this.node)this.node.style.setProperty('--final-elapsed',`-${Math.round(elapsed)}ms`);
    }
  }
}
