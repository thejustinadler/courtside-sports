import {previewBackground,previewBackgroundSvg,VENUE_PHOTOS,OCTAGON_ASSET,BOXING_RING_ASSET} from '../lib/preview-background.mjs';
// Approved broadcast accents for these venue photo pairings; use feed colors
// everywhere else. No overrides for logo, stats, score, or fallback artwork.
const venueAccent=new Map([
 ['NFL:BUF','#00338d'],['NFL:NE','#c60c30'],['NHL:EDM','#ff4c00'],
 ['NHL:SEA','#a3dce4'],['NBA:LAL','#552583'],['NBA:HOU','#ce0e2d'],
]);
const permitted=new Set([...VENUE_PHOTOS.filter(p=>['american-football','ice-hockey','hardwood-basketball'].includes(p.configuration)).map(p=>'/venue-backgrounds/'+p.file),OCTAGON_ASSET,BOXING_RING_ASSET]);
const panelProperties=['position','isolation'];
export class PreviewAssetCache {
 constructor({fetcher=(...args)=>fetch(...args),decode=async url=>{const image=new Image();image.src=url;await image.decode();},now=()=>Date.now()}={}){this.fetcher=fetcher;this.decode=decode;this.now=now;this.items=new Map();}
 get(url){
  if(!permitted.has(url))return Promise.resolve(null);
  const previous=this.items.get(url);
  if(previous&&this.now()<previous.retryAt)return previous.promise;
  const item={retryAt:Infinity,failures:previous?.failures||0,promise:null};
  item.promise=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
   try{
    const response=await this.fetcher(url,{cache:'force-cache',credentials:'omit',signal:controller.signal});
    if(!response.ok)return null;
    const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>768*1024||String.fromCharCode(...bytes.slice(0,4))!=='RIFF'||String.fromCharCode(...bytes.slice(8,12))!=='WEBP')return null;
    let text='';for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));const data='data:image/webp;base64,'+btoa(text);await this.decode(data);return data;
   }catch{return null;}
   finally{clearTimeout(timer);}
  })().then(data=>{
   if(!data)item.retryAt=this.now()+Math.min(30000,5000*2**Math.min(item.failures++,3));
   return data;
  });
  this.items.set(url,item);return item.promise;
 }
}
// Courtside's only layout transform is its wall's scale and 0/90/-90 rotation.
// Convert screen rectangles to design pixels, retaining fractional baselines.
export function localPreviewRect(rect,wall,matrix){
 const scale=Math.hypot(matrix.a,matrix.b);if(!Number.isFinite(scale)||scale<=0)return null;
 if(Math.abs(matrix.b)<.00001)return {x:(rect.left-wall.left)/scale,y:(rect.top-wall.top)/scale,width:rect.width/scale,height:rect.height/scale};
 if(Math.abs(matrix.a)>.00001)return null;
 return matrix.b>0?{x:(rect.top-wall.top)/scale,y:(wall.right-rect.right)/scale,width:rect.height/scale,height:rect.width/scale}:{x:(wall.bottom-rect.bottom)/scale,y:(rect.left-wall.left)/scale,width:rect.height/scale,height:rect.width/scale};
}
export function previewBand(panel){
 // The comparison page remains laid out in the existing rotator grid. Anchor
 // every position page to it so the photograph and fade never jump on rotation.
 const wall=panel.closest('.dashboard-wall'),heads=panel.querySelector('.ufc-preview-faceoff')||panel.querySelector('[data-stat-pane="comparison"] .preview-team-headings');
 if(!wall||!heads)return null;
 const matrix=new DOMMatrixReadOnly(getComputedStyle(wall).transform),bounds=wall.getBoundingClientRect();
 const p=localPreviewRect(panel.getBoundingClientRect(),bounds,matrix),h=localPreviewRect(heads.getBoundingClientRect(),bounds,matrix);
 if(!p||!h)return null;
 // TV panel art is full bleed. Keep the foreground safely inset.
 const fullBleed=panel.ownerDocument.body.classList.contains('tv-profile');
 const band={x:fullBleed?0:h.x-p.x,width:fullBleed?p.width:h.width,height:h.y+h.height-p.y,identityHeight:h.height};
 if(band.x<0||band.x+band.width>p.width+.01||band.height>p.height||band.height<=band.identityHeight)return null;
 const columns=[...heads.children].slice(0,2).map(e=>localPreviewRect(e.getBoundingClientRect(),bounds,matrix));
 if(columns.length===2&&columns.every(Boolean)){band.leftCenter=columns[0].x+columns[0].width/2-p.x-band.x;band.rightCenter=columns[1].x+columns[1].width/2-p.x-band.x;}
 return Object.fromEntries(Object.entries(band).map(([k,v])=>[k,Math.round(v*1000)/1000]));
}
export class PreviewBackground {
 constructor({assets=new PreviewAssetCache()}={}){this.assets=assets;this.panel=null;this.layer=null;this.original=null;this.key='';this.version=0;this.paints=new Map();this.observer=null;this.requestAsset=null;}
 reset(){this.observer?.disconnect();this.observer=null;this.layer?.remove();if(this.panel&&this.original)for(const p of panelProperties)this.panel.style[p]=this.original[p];this.panel=null;this.layer=null;this.original=null;this.key='';this.requestAsset=null;this.version++;}
 sync(panel,game,{now=Date.now(),stale=false}={}){
  const choice=previewBackground(game,{now,stale});
  if(!panel?.isConnected||!choice){this.reset();return;}
  const boxing=game.league==='BOXING'&&panel.classList.contains('boxing-matchup-preview');
  if(!boxing&&panel.querySelector('.stat-rotator')?.dataset.statKey!==game.id)return;
  this.game=game;this.options={stale};
  if(this.panel!==panel){this.reset();this.panel=panel;this.original=Object.fromEntries(panelProperties.map(p=>[p,panel.style[p]]));
   // A dedicated decorative paint layer avoids rerasterizing transformed logos
   // elsewhere in Chrome's wall layer. It takes no layout space or pointer input.
   // Negative stacking stays inside the panel, behind its unchanged foreground
   // and above its original background; no child rendering order is changed.
   // Clip the final transparent design pixel to contain fractional-scale sampling.
   panel.style.position='relative';panel.style.isolation='isolate';
   this.layer=panel.ownerDocument.createElement('div');this.layer.className='preview-venue-background';this.layer.setAttribute('aria-hidden','true');this.layer.style.cssText='position:absolute;top:0;z-index:-1;pointer-events:none;transform:translateZ(0);clip-path:inset(0 0 1px);background-size:100% 100%;background-repeat:no-repeat';panel.appendChild(this.layer);
   // TV styles/fonts can settle after the first poll. Recompute before paint
   // when their real boxes change, without waiting for the next game refresh.
   if(typeof ResizeObserver==='function'){this.observer=new ResizeObserver(()=>{if(this.panel===panel)this.sync(panel,this.game,this.options);});for(const node of [panel,...panel.querySelectorAll('.stat-rotator,.preview-team-headings,.ufc-preview-faceoff,.preview-start,.preview-season')])this.observer.observe(node);}
  }
  const band=previewBand(panel);if(!band){this.reset();return;}
  const combatIllustration=choice.sport==='octagon'||choice.sport==='boxing-ring';
  const colors=combatIllustration?[]:(game.teams||[]).slice(0,2).map(t=>choice.kind==='venue-photo'?(venueAccent.get(game.league+':'+t.code)||t.color):t.color),alternateColors=combatIllustration?[]:(game.teams||[]).slice(0,2).map(t=>t.alternateColor),key=JSON.stringify([game.league,choice,band,colors,alternateColors]);if(this.key===key){this.requestAsset?.();return;}
  this.key=key;const version=++this.version;
  const paint=data=>{
   if(this.version!==version||this.panel!==panel||!panel.isConnected)return;
   const paintKey=key+(data?'photo':'fallback');let image=this.paints.get(paintKey);
   if(!image){const svg=previewBackgroundSvg({...band,sport:choice.sport,league:game.league,dataUrl:data,colors:combatIllustration?[]:data?colors:(game.teams||[]).slice(0,2).map(t=>t.color),alternateColors});if(!svg)return;image='url("data:image/svg+xml;base64,'+btoa(svg)+'")';this.paints.set(paintKey,image);while(this.paints.size>8)this.paints.delete(this.paints.keys().next().value);}
   const layer=this.layer;layer.style.left=band.x+'px';layer.style.width=band.width+'px';layer.style.height=band.height+'px';layer.style.backgroundImage=image;layer.dataset.artKind=data&&choice.kind==='venue-photo'?'venue-photo':combatIllustration?'illustration':'team-gradient';layer.dataset.artKey=data?choice.key:'neutral-'+choice.sport;
  };
  // Paint only the team gradient while a venue photo decodes. Shared cached
  // promises settle before the next frame on repeated syncs; errors stay neutral.
  paint(null);
  // Only request artwork for the panel being displayed. Retrying the same
  // panel can replace a transient fallback without needing a page reload.
  this.requestAsset=null;
  if(choice.url){
   let lastRequest,settled=false;
   this.requestAsset=()=>{
    if(settled)return;
    const pending=this.assets.get(choice.url);
    if(pending===lastRequest)return;
    lastRequest=pending;pending.then(data=>{if(data){settled=true;paint(data);}});
   };
   this.requestAsset();
  }
 }
}
