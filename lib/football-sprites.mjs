// Original Courtside football art on a 2px lattice. Shared ink, cream highlights
// and limited team palette follow our hockey sprites; no copied game pixels,
// athlete likeness, jersey number or claim of the uniform worn in a real game.
// Caller retains source identity, surface anchor, ball trajectory and clocks.
const INK='#142936',WHITE='#f4edcf',SKIN='#dba982';
const hex=(s,f)=>/^#[0-9a-f]{6}$/i.test(s||'')?s:f;
const path=(fill,d,cls='')=>`<path${cls?` class="${cls}"`:''} fill="${fill}" d="${d}"/>`;
const shade=(c,m)=>'#'+c.slice(1).match(/../g).map(v=>Math.round(parseInt(v,16)*m).toString(16).padStart(2,'0')).join('');
export function footballPalette(c,{trim,accent,skin}={}){
 const primary=hex(c,'#7f9ca9'),rgb=primary.slice(1).match(/../g).map(v=>parseInt(v,16)),light=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>165;
 return{ink:INK,primary,shadow:shade(primary,.64),trim:hex(trim,light?INK:WHITE),accent:hex(accent,light?INK:WHITE),white:WHITE,skin:hex(skin,SKIN)};
}
// Joint chains are authored football anatomy, rasterized to a fixed 2px grid.
// This helper deliberately has no timer, randomness, browser state or fetch.
function joint(points,width,fill){
 const cells=new Set(),radius=Math.max(0,Math.round(width/4)-1);
 for(let i=1;i<points.length;i++){
  let[x,y]=points[i-1].map(n=>Math.round(n/2));const[ex,ey]=points[i].map(n=>Math.round(n/2)),dx=Math.abs(ex-x),sx=x<ex?1:-1,dy=-Math.abs(ey-y),sy=y<ey?1:-1;let err=dx+dy;
  for(;;){for(let yy=-radius;yy<=radius+(width>=4?1:0);yy++)for(let xx=-radius;xx<=radius+(width>=4?1:0);xx++)cells.add(`${x+xx},${y+yy}`);if(x===ex&&y===ey)break;const e=2*err;if(e>=dy){err+=dy;x+=sx;}if(e<=dx){err+=dx;y+=sy;}}
 }
 const rows=new Map();for(const cell of cells){const[x,y]=cell.split(',').map(Number);if(!rows.has(y))rows.set(y,[]);rows.get(y).push(x);}
 let d='';for(const[y,xs]of[...rows].sort((a,b)=>a[0]-b[0])){xs.sort((a,b)=>a-b);let first=xs[0],last=first;for(let i=1;i<=xs.length;i++){if(xs[i]===last+1){last=xs[i];continue;}d+=`M${first*2} ${y*2}h${(last-first+1)*2}v2H${first*2}Z`;first=last=xs[i];}}
 return path(fill,d);
}
function cleat(x,y,p){return `<g class="football-cleat-art">${path(INK,`M${x-4} ${y-4}h8v2h6v6H${x-6}v-4h2Z`)}${path(p.white,`M${x-4} ${y-2}h6v2h6v2H${x-4}Z`)}${path(INK,`M${x-4} ${y+4}h4v2h-4Zm10 0h4v2h-4Z`)}</g>`;}
function helmet(p,{x=0,y=0}={}){return `<g class="retro-football-helmet" transform="translate(${x} ${y})">${path(INK,'M-10-48H6v2h4v4h2v14H8v4H-8v-2h-4v-4h-2v-14h2v-2h2Z')}${path(p.primary,'M-8-46H6v2h2v4h2v8H-12v-10h2v-2h2Z')}${path(p.shadow,'M-12-38h4v6H4v4H-8v-2h-4Z')}${path(p.trim,'M-6-46h4v4h-4Zm-4 4h8v2h-8Zm-2 2h2v4h-2Z')}${path(p.skin,'M4-38h8v8H4Z')}${path(INK,'M4-38h8v2H4Zm-14 6H2v6H-6v-2h-4Z')}${path('#d7edf0','M4-36h14v2H6v4h10v-4h2v6H4Z')}${path(p.white,'M-8-32h4v4h-4Z')}</g>`;}
// Carry ball keeps the exact previous outline and centre (12,-14).
const carryBall=()=>`<g class="football-carried-ball">${path(INK,'M10-20h6v2h4v8h-4v2h-6v-2H6v-8h4Z')}${path('#bc7541','M10-18h6v2h2v4h-2v2h-6v-2H8v-4h2Z')}${path('#fff0cc','M12-18h2v8h-2Zm-2 2h6v2h-6Z')}</g>`;
const catchBall=()=>`<g class="football-caught-ball" transform="translate(-12 -6)">${carryBall()}</g>`;
export const FOOTBALL_ART_BOUNDS=Object.freeze({left:-30,right:28,top:-48,bottom:18});
export function renderFootballPlayer(c,kind='run',options={}){
 const p=footballPalette(c,options),throwing=['pass','incomplete','throw-ready','throw-follow'].includes(kind),kick=['field-goal','extra-point'].includes(kind),catching=kind==='catch'||kind==='catch-ready',recovering=kind==='fumble'||kind==='recover-ready',ballLost=kind==='ball-lost',brace=kind==='sack',secure=kind==='interception',celebrate=kind==='celebrate',defender=kind==='defender',idle=kind==='idle',kneel=kind==='kneel',fair=kind==='fair-catch';
 const pose=throwing?(kind==='throw-ready'||kind==='throw-follow'?kind:'throw'):kick?'kick':catching?'catch':recovering?'recover':brace?'brace':secure?'secure':celebrate?'celebrate':defender?'defender':idle?'idle':kneel?'kneel':fair?'fair-catch':'run';
 const lean=brace||recovering||defender,dy=kneel?9:recovering?6:brace?4:0;
 const legs=kneel?[[[-7,0],[-15,11],[-19,12]],[[5,0],[12,8],[15,12]]]:idle?[[[-7,-2],[-8,4],[-9,12]],[[5,-2],[7,5],[9,12]]]:celebrate?[[[-6,-2],[-8,6],[-10,12]],[[4,-2],[8,6],[10,12]]]:[[[-8,-2],[-12,4],[-18,10]],[[4,-2],[10,4],[10,12]]];
 let body=legs.map((chain,i)=>`<g class="${kick&&i?'retro-cleat':i?'retro-stride-b':'retro-stride-a'}">${kick&&i?path(INK,'M0-6h10v4h6v-4h6v10h-4v2H8V2H0Z')+path(p.white,'M2-4h6v4h8v4H10V0H2Z')+path(p.primary,'M16-4h4v6h-4Z')+path(p.white,'M18 2h6v2h-6Z')+path(INK,'M20 4h4v2h-4Z'):joint(chain,8,INK)+joint(chain,4,p.white)+path(p.primary,`M${chain[2][0]-2} ${chain[2][1]-6}h6v4h-6Z`)+cleat(...chain[2],p)}</g>`).join('');
 const torso=path(INK,'M-12-28H10v2h6v4h4v12h-6v8H-14v-6h-6v-14h4v-4h4Z')+path(p.primary,'M-12-26H10v2h6v6h-4v14H-12v-14h-6v-4h4v-2h2Z')+path(p.shadow,'M-12-18h4v12h-4Zm18-4h6v18H4v-4h2Z')+path(p.trim,'M-14-24h8v4h-10v-2h2Zm18 0h8v2h2v2H4Z')+path(p.accent,'M-8-12H2v2H-8Z')+path(INK,'M-12-4h24v4H-12Z')+path(p.white,'M-10-4h8v2h-8Z');
 body+=`<g transform="translate(${lean?2:0} ${dy})">${torso}</g>`;
 const hands=kind==='throw-ready'?[[-6,-14],[4,-27]]:kind==='throw-follow'?[[-16,-10],[23,-12]]:throwing?[[-20,-10],[20,-20]]:catching?[[-4,-20],[6,-18]]:recovering?[[0,-4],[16,-2]]:brace?[[8,-16],[20,-10]]:secure?[[6,-20],[18,-12]]:defender?[[9,-15],[24,-16]]:celebrate?[[-22,-36],[22,-38]]:fair?[[-17,-10],[14,-52]]:kneel?[[-8,-6],[13,-7]]:idle?[[-17,-8],[16,-9]]:kick?[[-22,-14],[20,-12]]:[[-22,-12],[18,-10]];
 const arms=hands.map((hand,i)=>{const shoulder=[i?12:-12,-22+dy],elbow=throwing&&i?(kind==='throw-follow'?[18,-19]:kind==='throw-ready'?[13,-32]:[20,-32]):celebrate?[i?20:-20,-24]:[hand[0]-(i?4:-4),hand[1]-4];return joint([shoulder,elbow,hand],8,INK)+joint([shoulder,elbow],4,p.primary)+path(p.trim,`M${elbow[0]-2} ${elbow[1]-2}h6v2h-6Z`)+path(p.skin,`M${hand[0]-2} ${hand[1]-2}h6v4h-6Z`)+path(INK,`M${hand[0]-4} ${hand[1]-4}h8v2h-8Z`)+path(p.white,`M${hand[0]-2} ${hand[1]+2}h6v2h-6Z`);}).join('');
 body+=`<g class="retro-action-arm">${arms}${kind==='throw-ready'?'<g transform="translate(-8 -13)">'+carryBall()+'</g>':throwing||kick||celebrate||defender||idle||fair||kind==='catch-ready'||kind==='recover-ready'||ballLost?'':catching?catchBall():carryBall()}</g>`;
 body+=helmet(p,{x:lean?4:0,y:dy});
 return `<g class="retro-athlete retro-football-player football-sprite" data-football-pose="${pose}" shape-rendering="crispEdges">${body}</g>`;
}
// Compact play-banner art uses the same helmet, pads and planted leg as the field.
export function renderFootballKickParts(c,kind='kickoff'){
 return `${path('#304b39','M6 65h67v3H6Z')}${path('#759368','M9 64h8v1H9Zm18 0h5v1h-5Zm29 0h10v1H56Z')}
 ${kind==='kickoff'?path('#83958c','M53 58h4v7h-4Z'):''}
 <g class="kick-banner-kicker"><g transform="translate(29 49) scale(.88)">${renderFootballPlayer(c,'field-goal')}</g></g>
 <g class="kick-banner-ball"><g transform="translate(55 54)"><path fill="#14221c" d="M-4-6h8v2h2v8H4v2h-8V4h-2v-8h2z"/><path fill="#bc7541" d="M-4-4h8v8h-8z"/><path fill="#fff0ca" d="M-1-4h2v8h-2zM-3-2h6v1h-6zm0 3h6v1h-6z"/></g></g>`;
}
