// One shared animation clock drives both rows in design-canvas pixels per second.
export const TICKER_SPEED = 28;
export const wrapPosition = (position, period) => period > 0 ? ((position % period) + period) % period : 0;
export function tickerDelta(previous, now, paused = false) {
  // Slow TV frames still advance, capped at 100ms. A long suspension never
  // catches up by jumping across unread cards.
  return paused || previous === null || now - previous > 1000 ? 0 : Math.min(100, Math.max(0, now - previous)) * TICKER_SPEED / 1000;
}
export function captureAnchor(layout, position, period) {
  const x = wrapPosition(position, period);
  const card = [...layout].reverse().find(item => item.left <= x) || layout[0];
  return card ? {id: card.id, offset: x - card.left, position: x} : {position: 0};
}
export function restoreAnchor(anchor, layout, period) {
  const card = layout.find(item => item.id === anchor?.id);
  return wrapPosition(card ? card.left + Math.min(anchor.offset, card.span - 0.01) : anchor?.position || 0, period);
}
// Reconcile existing cards instead of discarding the scrolling surface on every
// score/clock update. Unchanged images, text, focus and presentation copies stay
// mounted. Copy-only attributes never leak onto the accessible original.
function patchNode(current,next,copy=false) {
  if(!copy&&current.isEqualNode(next))return;
  if(current.nodeType!==1){current.nodeValue=next.nodeValue;return;}
  // Keep each conference decode/fallback across ticker score and clock refreshes.
  if(current.dataset?.conferenceBadge&&current.dataset.conferenceBadge===next.dataset?.conferenceBadge)return;
  // A failed, reused image does not fire error again. Keep its visible fallback
  // through data refreshes, but clear the failure when a new photo URL arrives.
  const imageMark=current.classList?.contains('team-mark')||current.classList?.contains('league-mark'),beforeImage=imageMark?current.querySelector('img'):null,afterImage=imageMark?next.querySelector('img'):null;
  const sameImage=Boolean(beforeImage&&afterImage&&beforeImage.getAttribute('src')===afterImage.getAttribute('src'));
  const keepFailure=sameImage&&current.classList.contains('image-missing'),keepLoaded=sameImage&&current.classList.contains('league-logo-loaded');
  const keepHidden=current.nodeName==='IMG'&&current.hidden&&current.parentElement?.classList?.contains('image-missing')&&current.getAttribute('src')===next.getAttribute('src');
  const presentation=name=>(copy&&['data-ticker-copy','aria-hidden','inert'].includes(name))||(keepHidden&&name==='hidden');
  for(const attribute of [...current.attributes])if(!presentation(attribute.name)&&!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
  for(const attribute of [...next.attributes])if(!presentation(attribute.name)&&current.getAttribute(attribute.name)!==attribute.value)current.setAttribute(attribute.name,attribute.value);
  if(keepFailure)current.classList.add('image-missing');
  if(keepLoaded)current.classList.add('league-logo-loaded');
  const children=[...next.childNodes];
  for(let i=0;i<children.length;i++){
    const before=current.childNodes[i],after=children[i];
    if(!before)current.append(after.cloneNode(true));
    else if(before.nodeType!==after.nodeType||before.nodeName!==after.nodeName)before.replaceWith(after.cloneNode(true));
    else patchNode(before,after);
  }
  while(current.childNodes.length>children.length)current.lastChild.remove();
}
function reconcileChildren(parent,children) {
  for(let i=0;i<children.length;i++)if(parent.children[i]!==children[i])parent.insertBefore(children[i],parent.children[i]||null);
  while(parent.children.length>children.length)parent.lastElementChild.remove();
}
const originals=track=>[...track.querySelectorAll('.rail-card')].filter(card=>!card.hasAttribute('data-ticker-copy'));
function copyCard(card){const copy=card.cloneNode(true);copy.dataset.tickerCopy='';copy.setAttribute('aria-hidden','true');copy.inert=true;return copy;}
export class RailTicker {
  constructor(container, viewport, track, {composite = false} = {}) {
    this.container = container; this.viewport = viewport; this.track = track;
    this.composite = composite && typeof track.animate === 'function';
    this.layout = []; this.copies = []; this.offset = 0; this.period = 0; this.position = 0; this.holds = new Set(); this.resumeAt = 0;
    const hold = reason => { this.holds.add(reason); this.parkMotion(); };
    const release = reason => { this.holds.delete(reason); this.resumeAt = Date.now() + 1500; };
    container.addEventListener('pointerenter', e => { if(e.pointerType !== 'touch'&&(globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches??true))hold('hover'); });
    container.addEventListener('pointerleave', () => release('hover'));
    // Remote focus can remain parked for hours. Pause briefly for navigation,
    // not forever just because a TV viewport or arrow retains keyboard focus.
    container.addEventListener('focusin', () => {this.resumeAt=Date.now()+2500;this.parkMotion();});
    container.addEventListener('focusout', e => { if(!container.contains(e.relatedTarget))this.resumeAt=Date.now()+1500; });
    container.addEventListener('pointerdown', () => hold('pointer'));
    for(const type of ['pointerup','pointercancel'])globalThis.addEventListener?.(type, () => release('pointer'));
    for(const type of ['wheel','keydown','touchend','touchcancel'])container.addEventListener(type, () => { this.resumeAt = Date.now() + 2500; this.parkMotion(); }, {passive:true});
    // scroll can come from touch inertia, scrollbar, keyboard or our own writes.
    viewport.addEventListener('scroll', () => {
      if(Math.abs(viewport.scrollLeft - this.written) > 1) {
        const native = viewport.scrollLeft;
        this.resumeAt = Date.now() + 2500;
        if(this.motion) {
          this.position = wrapPosition(this.motionPosition() + native, this.period);
          this.stopMotion();
          this.write();
        } else {
          this.position = native - this.offset; this.written = native;
        }
      }
    }, {passive:true});
    if(typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(viewport);
      this.observer.observe(track);
    }
  }
  motionPosition() {
    const time = this.motion?.currentTime;
    return Number.isFinite(time) ? wrapPosition(time * TICKER_SPEED / 1000, this.period) : this.position;
  }
  anchor() { return captureAnchor(this.layout, this.motionPosition(), this.period); }
  stopMotion() { if(this.motion){ this.motion.cancel(); this.motion=null; } }
  parkMotion() {
    if(!this.motion)return;
    this.position=this.motionPosition();
    this.stopMotion();
    this.write();
  }
  startMotion() {
    const position=wrapPosition(this.position,this.period);
    this.position=position;
    try {
      this.motion=this.track.animate([{transform:'translate3d(0px,0,0)'},{transform:`translate3d(${-this.period}px,0,0)`}],
        {duration:this.period*1000/TICKER_SPEED,iterations:Infinity,easing:'linear'});
      this.motion.currentTime=position*1000/TICKER_SPEED;
      this.viewport.scrollLeft=0;this.written=0;this.offset=0;
      this.track.style.transform='';
    } catch {
      this.stopMotion();
      this.composite=false;
      this.write();
    }
  }
  update(html) {
    if(html === this.html)return;
    const anchor = this.anchor(), template=this.track.ownerDocument.createElement('template');
    template.innerHTML=html;
    const incoming=[...template.content.children],keys=incoming.map(card=>card.dataset.gameId);
    this.html = html;
    if(incoming.length&&incoming.every(card=>card.matches('.rail-card')&&card.dataset.gameId)&&new Set(keys).size===keys.length){
      const existing=new Map(originals(this.track).map(card=>[card.dataset.gameId,card]));
      const cards=incoming.map(next=>{const card=existing.get(next.dataset.gameId);if(card){patchNode(card,next);return card;}return next;});
      reconcileChildren(this.track,[...cards,...this.copies.flat()]);
    }else{this.track.innerHTML=html;this.copies=[];}
    this.measure(anchor);
  }
  measure(anchor = this.anchor()) {
    const oldPeriod=this.period;
    const cards = originals(this.track);
    const gap = Number.parseFloat(globalThis.getComputedStyle?.(this.track).columnGap) || 0;
    const origin = cards[0]?.offsetLeft || 0;
    this.layout = cards.map((card, i) => ({id:card.dataset.gameId, left:card.offsetLeft-origin, span:card.offsetWidth+gap}));
    const last = this.layout.at(-1);
    this.period = last ? last.left + last.span : 0;
    this.looping = this.period - gap > this.viewport.clientWidth + 1;
    if(this.looping) {
      // Retain copies across measurements. Observing the track's new size can
      // deliver a second callback; it must not tear down and rebuild the loop.
      // Only the leading viewport needs a duplicate to bridge the loop seam.
      // Triplicating the entire seven-day slate used hundreds of extra images.
      const existing=new Map(this.copies.flat().map(card=>[card.dataset.gameId,card])),prefix=[];
      let width=0;
      for(const card of cards){
        const copy=existing.get(card.dataset.gameId);if(copy)patchNode(copy,card,true);
        prefix.push(copy||copyCard(card));width+=card.offsetWidth+gap;
        if(width>=this.viewport.clientWidth+gap)break;
      }
      this.copies=[prefix];
      reconcileChildren(this.track,[...cards,...this.copies.flat()]);
    }else{
      for(const copy of this.copies.flat())copy.remove();
      this.copies=[];
    }
    this.track.style.willChange=this.looping?'transform':'auto';
    const position = this.looping ? restoreAnchor(anchor,this.layout,this.period) : 0;
    // Keep the same compositor timeline through content-only clock and score
    // refreshes. Rebase it only if a card actually changed the visible geometry.
    if(!this.motion||oldPeriod!==this.period||!this.looping||Math.abs(position-(anchor?.position??0))>.01){
      const running=Boolean(this.motion);
      this.stopMotion();
      this.position=position;
      if(running&&this.looping)this.startMotion();
      else this.write();
    }
    for(const button of this.container.querySelectorAll('[data-rail-step]'))button.disabled=!this.looping;
  }
  write() {
    this.viewport.scrollLeft = this.position;
    // Read back browser quantization/clamping; keep the fractional accumulator.
    this.written = this.viewport.scrollLeft;
    // Some browsers quantize scrollLeft to whole CSS pixels. Retain native
    // scrolling for touch/keyboard, and paint its fractional remainder instead
    // of alternating stationary frames with one-pixel jumps at 28px/second.
    this.offset = this.written - this.position;
    this.track.style.transform = `translateX(${this.offset}px)`;
  }
  advance(delta, blocked = false) {
    if(!this.looping || blocked || this.holds.size || Date.now()<this.resumeAt){this.parkMotion();return;}
    if(this.composite){if(!this.motion)this.startMotion();return;}
    if(!delta)return;
    this.position = wrapPosition(this.position+delta,this.period); this.write();
  }
  move(step) {
    if(!this.looping)return;
    this.parkMotion();
    this.resumeAt = Date.now()+2500;
    const x=wrapPosition(this.position,this.period);
    const target=step>0?this.layout.find(card=>card.left>x+1):[...this.layout].reverse().find(card=>card.left<x-1);
    this.position=target?.left ?? (step>0?0:this.layout.at(-1).left);this.write();
  }
}
