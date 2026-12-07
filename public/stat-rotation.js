// Feed refreshes preserve the current page and its visible dwell.
export const STAT_DWELL_MS=8000;
export class StatRotation {
 constructor(){this.reset();}
 reset(){this.key=null;this.index=0;this.elapsed=0;this.previous=null;this.completed=false;this.wasPaused=false;this.page=null;this.finished=new Set();}
 sync(root,{now=Date.now(),paused=false,cycle=false}={}){
  const panes=[...(root?.querySelectorAll?.('[data-stat-pane]')||[])],key=root?.dataset?.statKey;
  if(!key||!panes.length){this.reset();return;}
  if(this.key!==key){this.reset();this.key=key;}
  // Reconcile refreshed data by page identity, not its former array position.
  const old=this.page,found=panes.findIndex(p=>p.dataset.statPane===old);
  if(old&&found>=0)this.index=found;
  else if(old){this.index=Math.min(this.index,panes.length-1);this.elapsed=0;this.completed=false;}
  const ids=new Set(panes.map(p=>p.dataset.statPane));
  for(const id of this.finished)if(!ids.has(id))this.finished.delete(id);
  // A newly available page must receive its own dwell, even if inserted before
  // the current page by a feed refresh. Existing page/time stay undisturbed.
  if(cycle&&this.completed&&panes.some(p=>!this.finished.has(p.dataset.statPane))){
   this.completed=false;this.index=panes.findIndex(p=>!this.finished.has(p.dataset.statPane));this.elapsed=0;
  }
  const delta=this.previous===null?0:Math.max(0,Math.min(1500,now-this.previous));this.previous=now;
  if(!paused&&!this.wasPaused&&!this.completed){
   this.elapsed+=delta;
   if(this.elapsed>=STAT_DWELL_MS){
    this.elapsed%=STAT_DWELL_MS;
    if(cycle){
     this.finished.add(panes[this.index].dataset.statPane);
     const next=Array.from({length:panes.length},(_,offset)=>(this.index+offset+1)%panes.length).find(index=>!this.finished.has(panes[index].dataset.statPane));
     if(next===undefined)this.completed=true;else this.index=next;
    }else this.index=(this.index+1)%panes.length;
   }
  }
  this.wasPaused=paused;this.page=panes[this.index].dataset.statPane;
  panes.forEach((pane,i)=>{const active=i===this.index;pane.classList.toggle('stat-pane-active',active);pane.setAttribute('aria-hidden',String(!active));});
 }
}
