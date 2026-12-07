import {fitHockeyArt} from './hockey-sprites.mjs';
const n=v=>Math.round(v*100)/100;
const blade={x:34,y:20};

// Keep the feed point independent of the fitted sprite and the illustrative
// puck. Prefer the native scale unless a compact sprite materially improves
// the blade's proximity to the point. Never claim exact rink-end ownership.
export function fitShotShooter(x,y,direction){
 const distance=p=>Math.hypot(x-p.releaseX,y-p.releaseY);
 const pose=scale=>{
  const aimX=x-direction*blade.x*scale,aimY=y-blade.y*scale;
  const bounds={left:-42*scale,right:42*scale,top:-46*scale,bottom:26*scale};
  const tryY=cy=>{
   const fit=fitHockeyArt(aimX,cy,bounds);
   return {...fit,scale,releaseX:fit.x+direction*blade.x*scale,releaseY:fit.y+blade.y*scale};
  };
  let best=tryY(aimY),bestGap=distance(best);
  if(bestGap>=8){
   // Merely fitting the body at the requested height pushes a corner skater
   // far across the ice. Search nearby heights so it hugs the rounded board.
   for(let delta=-90;delta<=90;delta+=3){
    const next=tryY(aimY+delta),gap=distance(next);
    if(gap+.01<bestGap){best=next;bestGap=gap;}
   }
  }
  return best;
 };
 const full=pose(1);
 if(distance(full)<8)return full;
 // Keep hard-corner art very close to match scale; give up exact blade
 // proximity before shrinking the skater substantially. The source pin is
 // unchanged, and the illustrative puck still starts at the fitted blade.
 const compact=pose(.94);
 return distance(compact)+3<distance(full)?compact:full;
}

const endX=({reaction,poseX,goalX,facing})=>reaction==='save'?poseX+13*facing:
 reaction==='goal'?goalX-10*facing:reaction==='miss'?goalX-22*facing:reaction==='iron'?goalX:goalX+44*facing;

export function shotFacing(scene,x){
 const dx=endX(scene)-x;
 return Math.abs(dx)>12?Math.sign(dx):-scene.facing;
}

export function shotIllustration({scene,verified,pose,pin}){
 const {facing,goalX,backX,top,bottom,reaction}=scene;
 const x=pose.releaseX,y=pose.releaseY;
 const toX=endX(scene);
 const toY=reaction==='miss'?(y<142?88:196):reaction==='iron'?top:142;
 const release=pin&&Math.hypot(x-pin.x,y-pin.y)<.02?'reported-pin':'fitted-blade';
 // A shot from directly beside the end cue need not draw a detached streak.
 // Keep the outcome readable, even when the fitted release is already there.
 const travel=Math.hypot(toX-x,toY-y)>=9;
 const angle=Math.atan2(toY-y,toX-x)*180/Math.PI;
 const motion=travel?`<g transform="translate(${n(x)} ${n(y)})"><g class="retro-shot-puck" style="--puck-dx:${n(toX-x)}px;--puck-dy:${n(toY-y)}px"><path d="M-7 0h-16" transform="rotate(${n(angle)})" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".72"/><circle r="6.5" fill="#101d26" stroke="#fff" stroke-width="2.5"/></g></g>`:'';
 const puck='<circle r="5" fill="#142936" stroke="#fff" stroke-width="2"/>';
 const cue=reaction==='save'?`<path d="M${-12*facing}-12h${8*facing}v24h${-8*facing}z" fill="#e7f3f4" stroke="#135565" stroke-width="2.5"/>${puck}<path class="hockey-pad-impact" d="M${5*facing} -8l${11*facing} -8m${-8*facing} 16h${11*facing}m${-14*facing} 8l${11*facing} 8" fill="none" stroke="#16819b" stroke-width="3.5" stroke-linecap="square"/>`:
  reaction==='miss'?`<path d="M${-26*facing} -4h${14*facing}m${-17*facing} 11h${13*facing}m${21*facing}-14l${11*facing} 8 ${-11*facing} 8" fill="none" stroke="#a65916" stroke-width="3.5" stroke-linecap="square"/>${puck}`:
  reaction==='iron'?`${puck}<path d="M-15 -9l5 4M-4 -18l2 8M9 -16l-3 8M14 -7l-6 5" fill="none" stroke="#b36e27" stroke-width="4" stroke-linecap="round"/>`:
  reaction==='goal'?`${puck}<path d="M${goalX-toX} ${top-142}H${backX-toX}V${bottom-142}H${goalX-toX}" fill="none" stroke="#f14661" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`:'';
 return `<g class="retro-illustrative-shot" data-shot-ending="${reaction}" data-shot-end-x="${n(toX)}" data-shot-end-y="${n(toY)}" data-shot-release="${release}" aria-label="Illustrative trajectory toward ${verified?'the verified defending net':'a schematic net'}; not a recorded puck path">${motion}${cue?`<g transform="translate(${n(toX)} ${n(toY)})"><g data-shot-outcome-cue="${reaction}" class="retro-shot-result${reaction==='goal'?' retro-goal-entry':''}">${cue}</g></g>`:''}</g>`;
}
