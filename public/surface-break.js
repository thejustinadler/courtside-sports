import {surfaceBreak,SURFACE_BREAK_DURATION_MS,ZAMBONI_CYCLE_MS,postgameSkaterKey} from '../lib/surface-breaks.mjs';
// CSS loops for as long as the displayed snapshot confirms a break. Keep the
// elapsed phase across ordinary polls/remounts; suppression never consumes it.
export class SurfaceBreakPlayer {
  constructor({now=()=>performance.now()}={}){this.now=now;this.active=null;this.node=null;this.nodes=[];}
  stop(){for(const n of this.nodes){n.classList.remove('break-running');n.classList.remove('break-still');}this.nodes=[];this.node=null;this.active=null;}
  sync(root,game,{fresh=true,enabled=true,visible=true,reducedMotion=false}={}){
    const state=surfaceBreak(game),key=state&&game.id?state.key:null;
    const allowed=key&&fresh&&enabled&&visible&&(!reducedMotion||state.kind==='halftime')&&!game.statsStale&&!game.scoreboardStale&&!game.displayFrozen;
    if(!allowed){this.stop();return;}
    if(this.active?.key!==key)this.stop();
    const node=root?.querySelector?.('[data-surface-break]');
    if(!node||node.dataset.surfaceBreak!==key){this.stop();return;}
    if(!this.active)this.active={key,started:this.now()};
    const nodes=root?.querySelectorAll?[...root.querySelectorAll('[data-surface-break]')].filter(n=>n.dataset.surfaceBreak===key):[node];
    const mode=reducedMotion?'break-still':'break-running';
    if(node!==this.node||nodes.some((n,i)=>n!==this.nodes[i])||nodes.length!==this.nodes.length||this.active.mode!==mode){
      for(const n of this.nodes){n.classList.remove('break-running');n.classList.remove('break-still');}this.node=node;this.nodes=nodes;this.active.mode=mode;
      // Keep the full offset: the dance and drive have different cycle lengths.
      const elapsed=Math.max(0,this.now()-this.active.started);
      for(const n of nodes){n.style.setProperty('--break-elapsed',`-${Math.round(elapsed)}ms`);
      n.style.setProperty('--break-duration',`${SURFACE_BREAK_DURATION_MS}ms`);
      if(state.kind==='intermission')n.style.setProperty('--zamboni-cycle',`${ZAMBONI_CYCLE_MS}ms`);
      n.classList.add(mode);}
    }
  }
}

// Final-game motion must not use the inprogress-only stoppage/break gate.
export class PostgameSkaterPlayer {
  constructor({now=()=>performance.now()}={}){this.now=now;this.active=null;this.node=null;}
  stop(){this.node?.classList.remove('skater-running');this.node=null;this.active=null;}
  sync(root,game,{fresh=false,enabled=true,visible=true,reducedMotion=false}={}){
    const key=postgameSkaterKey(game);
    const allowed=key&&fresh&&enabled&&visible&&!reducedMotion&&!game.statsStale&&!game.scoreboardStale&&!game.displayFrozen;
    if(!allowed){this.stop();return;}
    if(this.active?.key!==key)this.stop();
    const node=root?.querySelector?.('[data-postgame-skater]');
    if(!node||node.dataset.postgameSkater!==key){this.stop();return;}
    if(!this.active)this.active={key,started:this.now()};
    if(node!==this.node){
      this.node?.classList.remove('skater-running');this.node=node;
      node.style.setProperty('--skater-elapsed',`-${Math.round(Math.max(0,this.now()-this.active.started))}ms`);
      node.classList.add('skater-running');
    }
  }
}
