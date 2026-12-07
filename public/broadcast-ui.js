import {safeBroadcastLogo} from '/images.mjs';
const escapeBroadcast=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Vetted, bundled artwork only. Exact names prevent similarly named
// local stations or untrusted data from selecting arbitrary paths.
const bundledNetworkLogos=Object.freeze({
  'prime video':{src:'/network-logos/prime-video.png',preferred:true},
  'amazon prime video':{src:'/network-logos/prime-video.png',preferred:true},
  'tnt':{src:'/network-logos/tnt.svg'},
  'cbs':{src:'/network-logos/cbs.svg'},
  'fox':{src:'/network-logos/fox.svg'},
  'nbc':{src:'/network-logos/nbc.png'},
  'paramount+':{src:'/network-logos/paramount-plus.svg'},
  'paramount plus':{src:'/network-logos/paramount-plus.svg'}
});
const bundledNetworkLogo=name=>Object.hasOwn(bundledNetworkLogos,String(name||'').trim().toLowerCase())?bundledNetworkLogos[String(name||'').trim().toLowerCase()]:null;
// Keep a visible network name even when the provider omits or fails its logo.
export function broadcastBadges(game,{compact=false}={}) {
  const broadcasts=(Array.isArray(game?.broadcasts)?game.broadcasts:[]).filter(b=>b&&b.region==='us'&&['tv','streaming'].includes(b.type)&&typeof b.name==='string'&&b.name.trim());
  if(!broadcasts.length)return '<span class="broadcast-unknown">US broadcast TBD</span>';
  // Source order is authoritative within each market. Do not invent a
  // network ranking; keep source data intact and select only for presentation.
  const shown=[broadcasts.find(b=>b.market==='national')||broadcasts[0]];
  return `<span class="broadcasts ${compact?'compact-broadcasts':''}">${shown.map(b=>{const darkLogo=safeBroadcastLogo(b.darkLogo),providerLogo=darkLogo||safeBroadcastLogo(b.logo),selected=bundledNetworkLogo(b.name),bundled=selected?.preferred?selected:providerLogo?null:selected,logo=bundled?.preferred?bundled.src:providerLogo||bundled?.src;return `<span class="broadcast-badge ${logo?'has-broadcast-logo':''} ${logo&&!darkLogo&&!bundled?'broadcast-default-logo':''} ${bundled?'broadcast-bundled-logo':''}" title="${escapeBroadcast(b.label||b.name)}${b.type==='streaming'?' · Streaming':''}">${logo?`<img class="broadcast-logo" src="${escapeBroadcast(logo)}" alt="${escapeBroadcast(b.name)}" referrerpolicy="no-referrer" decoding="async">`:''}<span class="broadcast-name">${escapeBroadcast(b.name)}</span>${b.market==='regional'?'<small>Regional</small>':''}</span>`;}).join('')}</span>`;
}
