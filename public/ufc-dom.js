// Only source-tooltip metadata may be patched in place. Visible text, structure,
// image URLs and every other attribute still require the caller's normal render.
export function patchUfcMetadata(root,oldHtml,newHtml){
  const document=root?.ownerDocument;
  if(!document?.createElement||!root?.querySelectorAll)return false;
  const before=document.createElement('template'),after=document.createElement('template');
  if(!before.content?.querySelectorAll||!after.content?.querySelectorAll)return false;
  before.innerHTML=oldHtml;after.innerHTML=newHtml;
  const oldElements=[...before.content.querySelectorAll('*')],newElements=[...after.content.querySelectorAll('*')];
  if(oldElements.length!==newElements.length)return false;
  const titles=newElements.map(element=>element.getAttribute('title'));
  for(const element of [...oldElements,...newElements])element.removeAttribute('title');
  if(before.innerHTML!==after.innerHTML)return false;
  const live=[...root.querySelectorAll('*')];
  // Never patch a stale or independently replaced subtree using positional data.
  if(live.length!==newElements.length||live.some((element,index)=>element.tagName!==newElements[index].tagName))return false;
  for(let index=0;index<live.length;index++){
    const value=titles[index],element=live[index];
    if(value===null){if(element.hasAttribute('title'))element.removeAttribute('title');}
    else if(element.getAttribute('title')!==value)element.setAttribute('title',value);
  }
  return true;
}

const observedPortraits=new WeakSet();
export function prepareUfcPortraits(root){
  for(const image of root?.querySelectorAll?.('.fighter-mark img, .ufc-fighter-portrait img')||[]){
    const wrapper=image.parentElement;if(!wrapper?.classList)continue;
    const settle=()=>{
      // Portrait nodes may move to a replacement preview frame while loading.
      const wrapper=image.parentElement;if(!wrapper?.classList)return;
      wrapper.classList.remove('ufc-image-pending');
      const failed=!(image.naturalWidth>0);
      wrapper.classList.toggle('image-missing',failed);image.hidden=failed;
    };
    if(!observedPortraits.has(image)){
      observedPortraits.add(image);
      image.addEventListener('load',settle);image.addEventListener('error',settle);
    }
    if(image.complete)settle();else wrapper.classList.add('ufc-image-pending');
  }
}

// Patch only cumulative heat/counts and the existing stat bars for one exact
// bout. Immutable structure/identities/artwork must match before reusing nodes.
export function patchUfcLivePanel(root,oldHtml,newHtml){
 const document=root?.ownerDocument;if(!document?.createElement)return false;
 const before=document.createElement('template'),after=document.createElement('template');before.innerHTML=oldHtml;after.innerHTML=newHtml;
 if(!before.content?.querySelector||!after.content?.querySelector||!root.querySelector)return false;
 const a=before.content.querySelector('.ufc-live-surface'),b=after.content.querySelector('.ufc-live-surface'),live=root.querySelector('.ufc-live-surface');
 if(!a||!b||!live||!a.dataset.boutId||a.dataset.boutId!==b.dataset.boutId||live.dataset.boutId!==b.dataset.boutId)return false;
 const tones=[...b.querySelectorAll('[data-ufc-heat-tone=red]')].map(e=>e.style.opacity);
 const heats=[...b.querySelectorAll('[data-ufc-heat]')].map(e=>({opacity:e.style.opacity,label:e.getAttribute('aria-label')})),counts=[...b.querySelectorAll('[data-ufc-count]')].map(e=>e.textContent),stats=after.content.querySelector('.center-stats')?.outerHTML;
 for(const fragment of [before.content,after.content]){
  for(const e of fragment.querySelectorAll('[data-ufc-heat]')){e.removeAttribute('style');e.removeAttribute('aria-label');}
  for(const e of fragment.querySelectorAll('[data-ufc-heat-tone=red]'))e.removeAttribute('style');
  for(const e of fragment.querySelectorAll('[data-ufc-count]'))e.textContent='';
  const node=fragment.querySelector('.center-stats');if(node)node.innerHTML='';
 }
 if(before.innerHTML!==after.innerHTML)return false;
 const tintTargets=[...live.querySelectorAll('[data-ufc-heat-tone=red]')];if(tintTargets.length!==tones.length)return false;
 const targets=[...live.querySelectorAll('[data-ufc-heat]')],numbers=[...live.querySelectorAll('[data-ufc-count]')];if(targets.length!==heats.length||numbers.length!==counts.length)return false;
 tintTargets.forEach((e,i)=>{if(e.style.opacity!==tones[i])e.style.opacity=tones[i];});
 targets.forEach((e,i)=>{if(e.style.opacity!==heats[i].opacity)e.style.opacity=heats[i].opacity;e.setAttribute('aria-label',heats[i].label);});numbers.forEach((e,i)=>{if(e.textContent!==counts[i])e.textContent=counts[i];});
 const current=root.querySelector('.center-stats');if(current&&stats&&current.outerHTML!==stats)current.outerHTML=stats;
 return true;
}

// Keep actual decoded portrait nodes for the visible and next scheduled matchup.
// A new IMG, even for a cached URL, can briefly paint the initials again. Moving
// a matching node into the new frame preserves decoded pixels without ever
// retaining the previous fighter beneath a new name. At most eight nodes live
// here (two matchups × two fighters × header/support); no all-card image flood.
function previewPortraitUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='a.espncdn.com'&&!u.port&&!u.username&&!u.password&&/^\/i\/headshots\/mma\/players\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(u.pathname)?u.href:null;}catch{return null;}
}
export class UfcPreviewImages{
 constructor(document=globalThis.document){this.document=document;this.images=new Map();}
 prepare(games=[]){
  if(!this.document?.createElement)return;
  const urls=[...new Set(games.slice(0,2).filter(g=>g?.league==='UFC'&&g.status==='scheduled').flatMap(g=>(g.teams||[]).slice(0,2).map(t=>previewPortraitUrl(t.image))).filter(Boolean))].slice(0,4),keep=new Set();
  for(const scope of ['featured','support'])for(const url of urls){
   const key=scope+'|'+url;keep.add(key);if(this.images.has(key))continue;
   const image=this.document.createElement('img');if(!image?.setAttribute)continue;
   image.setAttribute('referrerpolicy','no-referrer');image.setAttribute('decoding','async');image.setAttribute('alt','');image.src=url;
   // Decoding is optional preparation, never a promise that blocks rotation.
   image.decode?.().catch(()=>{});this.images.set(key,image);
  }
  for(const key of this.images.keys())if(!keep.has(key)){const image=this.images.get(key);if(!image.isConnected&&!image.complete)image.removeAttribute('src');this.images.delete(key);}
 }
 replace(root,html,scope){
  const document=root?.ownerDocument;if(!document?.createElement||!root.replaceChildren||!root.querySelectorAll)return false;
  const template=document.createElement('template');if(!template?.content?.querySelectorAll)return false;template.innerHTML=html;
  const selector='.fighter-mark img, .ufc-fighter-portrait img',old=[...root.querySelectorAll(selector)],used=new Set();
  for(const placeholder of template.content.querySelectorAll(selector)){
   const url=previewPortraitUrl(placeholder.getAttribute('src'));if(!url)continue;
   const image=old.find(node=>!used.has(node)&&previewPortraitUrl(node.getAttribute('src'))===url)||this.images.get(scope+'|'+url);
   if(!image||used.has(image))continue;used.add(image);
   // Only the new frame's approved attributes survive; src stays untouched to
   // avoid refetch. Failure/pending presentation is reconciled after commit.
   for(const attribute of [...image.attributes])if(attribute.name!=='src'&&!placeholder.hasAttribute(attribute.name))image.removeAttribute(attribute.name);
   for(const attribute of [...placeholder.attributes])if(attribute.name!=='src'&&image.getAttribute(attribute.name)!==attribute.value)image.setAttribute(attribute.name,attribute.value);
   placeholder.replaceWith(image);
  }
  root.replaceChildren(template.content);return true;
 }
}

// Boxing uses exact already-approved source URLs and its own cache. Snapshot
// eligibility once per handoff so a late photo cannot pop in under either
// panel. No network promise delays the TV rotation and no old face is reused.
export class BoxingPreviewImages{
 constructor(document=globalThis.document){this.document=document;this.images=new Map();this.key=undefined;this.frame=null;}
 prepare(current={},next={}){
  const keys=new Set();
  for(const scope of ['featured','support']){
   for(const src of new Set([...(current[scope]||[]).slice(0,2),...(next[scope]||[]).slice(0,2)])){
    const key=scope+'|'+src;
    keys.add(key);if(this.images.has(key))continue;
    const image=this.document.createElement('img'),record={image,ready:false};this.images.set(key,record);
    image.alt='';image.referrerPolicy='no-referrer';image.decoding='async';
    if(typeof image.decode!=='function')image.addEventListener('load',()=>{record.ready=image.naturalWidth>0;},{once:true});
    image.src=src;
    if(typeof image.decode==='function')image.decode().then(()=>{record.ready=image.naturalWidth>0;}).catch(()=>{});
   }
  }
  for(const [key,record] of this.images)if(!keys.has(key)){
   if(!record.image.isConnected&&!record.image.complete)record.image.removeAttribute('src');
   this.images.delete(key);
  }
 }
 present(key,sources){
  if(this.key===key)return;
  const lock=this.key!==undefined&&key!==null;
  this.key=key;this.frame=lock?new Map():null;
  if(!lock)return;
  for(const scope of ['featured','support'])for(const src of sources[scope]||[]){
   const id=scope+'|'+src,r=this.images.get(id);
   if(r?.ready&&r.image.naturalWidth>0)this.frame.set(id,r.image);
  }
 }
 replace(root,html,scope){
  if(this.frame===null)return false; // cold mount behaves as before
  const template=root.ownerDocument.createElement('template');template.innerHTML=html;
  const used=new Set();
  for(const slot of template.content.querySelectorAll(scope==='featured'?'.boxing-header-photo':'.boxing-portrait-photo')){
   const image=this.frame.get(scope+'|'+slot.getAttribute('src'));
   if(!image||used.has(image)){
    slot.parentElement.classList.add('image-missing');slot.remove();continue;
   }
   used.add(image);
   for(const attr of [...image.attributes])if(attr.name!=='src'&&!slot.hasAttribute(attr.name))image.removeAttribute(attr.name);
   for(const attr of [...slot.attributes])if(attr.name!=='src')image.setAttribute(attr.name,attr.value);
   slot.replaceWith(image);
  }
  root.replaceChildren(template.content);
  return true;
 }
}
