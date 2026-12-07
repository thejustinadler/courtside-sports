// One short, source-triggered illustration. Static endpoints are the default,
// so reduced motion and browsers without SVG geometry retain the full result.
export const REPLAY_DURATION_MS=2400;
export function startSurfaceReplay(root,{reducedMotion=false,onStateChange=()=>{},requestFrame=globalThis.requestAnimationFrame?.bind(globalThis),cancelFrame=globalThis.cancelAnimationFrame?.bind(globalThis)}={}){
  const surface=root?.querySelector?.('.replay-ready');
  if(!surface||reducedMotion||!requestFrame)return ()=>{};
  const path=surface.querySelector('[data-replay-path]'),marker=surface.querySelector('[data-replay-marker]'),gain=surface.querySelector('[data-replay-gain]')||root?.querySelector?.('.latest-play-banner [data-replay-gain]');
  const finalGain=gain?Number(gain.dataset.replayGain):null;
  const duration=surface.dataset.replayKind==='rink'?1600:REPLAY_DURATION_MS;
  let length=null;
  try{if(path?.getTotalLength&&marker)length=path.getTotalLength();}catch{}
  const draw=t=>{
    if(Number.isFinite(length)&&length>0){const p=path.getPointAtLength(length*t);marker.setAttribute('transform',`translate(${p.x} ${p.y})`);path.style.strokeDasharray='1';path.style.strokeDashoffset=String(1-t);}
    if(gain&&Number.isFinite(finalGain)){const value=t===1?finalGain:Math.round(finalGain*t);gain.textContent=`${value>0?'+':''}${value}`;}
  };
  let id=null,started=null,stopped=false;
  const finish=()=>{if(stopped)return;stopped=true;onStateChange(false);if(id!==null)cancelFrame?.(id);draw(1);if(path){path.style.strokeDasharray='';path.style.strokeDashoffset='';}surface.classList.remove('replay-running');surface.classList.remove('confirmed-score-surface');for(const node of surface.querySelectorAll?.('.replay-callout-enter,.animate-hockey-event')||[]){node.classList.remove('replay-callout-enter');node.classList.remove('animate-hockey-event');}};
  const tick=now=>{if(stopped)return;if(started===null)started=now;const t=Math.min(1,Math.max(0,(now-started)/duration));draw(1-Math.pow(1-t,2));if(t<1)id=requestFrame(tick);else finish();};
  surface.classList.add('replay-running');onStateChange(true);draw(0);id=requestFrame(tick);
  return finish;
}
