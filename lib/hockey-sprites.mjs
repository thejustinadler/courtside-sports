// Original Courtside 2px-grid art, drawn from scratch. No reference pixels,
// external sprite sheets, athlete likeness, numbers or uniform claim.
// Poses are illustrative: caller owns exact source identity, location and clock.
const INK='#142936',ICE='#d7edf0',WHITE='#f4edcf',WOOD='#be8750';
const colour=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:fallback;
export const NHL_SURFACE_RETRO_MS=3000;
const path=(fill,d)=>`<path fill="${fill}" d="${d}"/>`;
// Rasterize a short, original joint chain to a 2px lattice. Compress each row
// into filled paths so the browser needs neither a canvas nor a frame callback.
function joint(points,width,fill){
 const cells=new Set(),radius=Math.max(0,Math.round(width/4)-1);
 for(let i=1;i<points.length;i++){
  let [x,y]=points[i-1].map(n=>Math.round(n/2));const [ex,ey]=points[i].map(n=>Math.round(n/2)),dx=Math.abs(ex-x),sx=x<ex?1:-1,dy=-Math.abs(ey-y),sy=y<ey?1:-1;let err=dx+dy;
  for(;;){for(let yy=-radius;yy<=radius+(width>=4?1:0);yy++)for(let xx=-radius;xx<=radius+(width>=4?1:0);xx++)cells.add(`${x+xx},${y+yy}`);if(x===ex&&y===ey)break;const e=2*err;if(e>=dy){err+=dy;x+=sx;}if(e<=dx){err+=dx;y+=sy;}}
 }
 const rows=new Map();for(const cell of cells){const[x,y]=cell.split(',').map(Number);if(!rows.has(y))rows.set(y,[]);rows.get(y).push(x);}
 let d='';for(const[y,xs]of [...rows].sort((a,b)=>a[0]-b[0])){xs.sort((a,b)=>a-b);let first=xs[0],last=first;for(let i=1;i<=xs.length;i++){if(xs[i]===last+1){last=xs[i];continue;}d+=`M${first*2} ${y*2}h${(last-first+1)*2}v2H${first*2}Z`;first=last=xs[i];}}
 return path(fill,d);
}
const POSES={
 ready:{head:[4,-36],hip:[-4,-2],legs:[[[-8,0],[-14,8],[-14,16]],[[2,0],[8,8],[6,18]]],hands:[[2,-12],[14,-4]],stick:[[0,-14],[24,18],[34,18]]},
 glide:{head:[6,-38],hip:[-4,-4],legs:[[[-8,-2],[-18,6],[-18,16]],[[2,-2],[10,6],[8,18]]],hands:[[4,-14],[16,-6]],stick:[[2,-16],[26,16],[36,16]]},
 strideA:{head:[8,-38],hip:[-2,-4],legs:[[[-6,-2],[-18,6],[-24,12]],[[4,-2],[10,6],[6,18]]],hands:[[6,-14],[16,-6]],stick:[[4,-16],[26,16],[36,16]]},
 strideB:{head:[6,-36],hip:[-4,-2],legs:[[[-8,0],[-12,8],[-8,18]],[[2,0],[12,6],[20,12]]],hands:[[4,-12],[16,-4]],stick:[[2,-14],[26,18],[36,18]]},
 crouch:{head:[10,-28],hip:[-6,0],legs:[[[-10,2],[-18,8],[-18,18]],[[0,2],[10,8],[8,18]]],hands:[[6,-6],[18,2]],stick:[[4,-8],[26,18],[36,18]]},
 windup:{head:[0,-38],hip:[-4,-2],legs:[[[-8,0],[-16,8],[-18,18]],[[2,0],[12,8],[12,18]]],hands:[[-10,-18],[-20,-26]],stick:[[-8,-16],[-26,-38],[-32,-38]]},
 contact:{head:[10,-30],hip:[-4,0],legs:[[[-8,2],[-18,8],[-22,16]],[[2,2],[12,8],[10,18]]],hands:[[6,-4],[20,8]],stick:[[2,-8],[28,20],[38,20]]},
 follow:{head:[6,-36],hip:[-2,-2],legs:[[[-6,0],[-16,8],[-18,18]],[[4,0],[10,8],[6,18]]],hands:[[12,-14],[22,-22]],stick:[[10,-10],[30,-34],[38,-34]]},
 brace:{head:[12,-28],hip:[-4,2],legs:[[[-8,4],[-16,10],[-18,18]],[[2,4],[10,10],[10,18]]],hands:[[14,-14],[22,-6]],stick:[[20,-12],[26,18],[36,18]]},
 reach:{head:[10,-30],hip:[-6,0],legs:[[[-10,2],[-20,8],[-24,16]],[[0,2],[10,8],[8,18]]],hands:[[10,-6],[22,4]],stick:[[6,-10],[30,18],[38,18]]},
 secure:{head:[4,-32],hip:[-4,0],legs:[[[-8,2],[-16,10],[-16,18]],[[2,2],[8,10],[8,18]]],hands:[[0,-6],[10,2]],stick:[[-4,-10],[20,18],[30,18]]},
 ease:{head:[6,-34],hip:[-4,-2],legs:[[[-8,0],[-16,8],[-16,18]],[[2,0],[10,8],[8,18]]],hands:[[6,-10],[16,-2]],stick:[[4,-12],[24,18],[34,18]]},
 braceEase:{head:[8,-32],hip:[-4,0],legs:[[[-8,2],[-16,10],[-18,18]],[[2,2],[10,10],[10,18]]],hands:[[10,-14],[18,-6]],stick:[[16,-12],[26,18],[36,18]]},
 resetDot:{head:[8,-30],hip:[-6,0],legs:[[[-10,2],[-18,8],[-18,18]],[[0,2],[10,8],[8,18]]],hands:[[4,-8],[14,0]],stick:[[2,-10],[24,18],[34,18]]},
 coast:{head:[12,-34],hip:[-4,-2],legs:[[[-8,0],[-18,8],[-22,16]],[[2,0],[12,8],[10,18]]],hands:[[12,-12],[22,-8]],stick:[[10,-14],[24,14],[36,14]]},
 coastEdge:{head:[8,-36],hip:[-4,-4],legs:[[[-8,-2],[-18,6],[-18,16]],[[2,-2],[10,6],[8,18]]],hands:[[8,-14],[18,-6]],stick:[[6,-16],[24,16],[36,16]]},
 coastSet:{head:[6,-36],hip:[-4,-2],legs:[[[-8,0],[-16,8],[-16,18]],[[2,0],[8,8],[6,18]]],hands:[[4,-12],[16,-4]],stick:[[2,-14],[24,18],[34,18]]},
 braceRide:{head:[0,-30],hip:[-8,0],legs:[[[-12,2],[-18,8],[-20,18]],[[-2,2],[10,8],[12,18]]],hands:[[2,-10],[18,-6]],stick:[[12,-12],[26,16],[36,16]]},
 braceSet:{head:[4,-34],hip:[-4,0],legs:[[[-8,2],[-16,10],[-16,18]],[[2,2],[10,10],[10,18]]],hands:[[6,-12],[18,-6]],stick:[[12,-12],[26,18],[36,18]]},
 dotRise:{head:[2,-36],hip:[-6,-2],legs:[[[-10,0],[-18,8],[-18,18]],[[0,0],[10,8],[8,18]]],hands:[[-2,-10],[10,-2]],stick:[[-4,-12],[22,14],[34,14]]},
 dotSet:{head:[6,-32],hip:[-6,0],legs:[[[-10,2],[-18,8],[-18,18]],[[0,2],[10,8],[8,18]]],hands:[[2,-8],[14,-2]],stick:[[0,-10],[24,16],[36,16]]},
 celebrate:{head:[2,-38],hip:[-4,-2],legs:[[[-8,0],[-14,8],[-16,18]],[[2,0],[8,8],[10,18]]],hands:[[-18,-34],[24,-36]],stick:[[22,-42],[26,8],[34,10]]}
};
export const HOCKEY_POSES=Object.freeze(Object.keys(POSES));
// Conservative union of all authored skater paths, including blades/stick.
export const HOCKEY_SPRITE_BOUNDS=Object.freeze({skater:{left:-34,right:42,top:-46,bottom:26},goalie:{left:-30,right:30,top:-46,bottom:22}});
// Fit only decorative art inside the existing rounded ice. Source pins and
// verified net/crease coordinates never pass through this callout adjustment.
export function fitHockeyArt(x,y,bounds=HOCKEY_SPRITE_BOUNDS.skater){
 const py=Math.max(30-bounds.top,Math.min(254-bounds.bottom,y));
 const inset=yy=>{const d=Math.max(0,120-yy,yy-164);return 90-Math.sqrt(Math.max(0,8100-d*d));};
 const edge=Math.max(inset(py+bounds.top),inset(py+bounds.bottom));
 return {x:Math.max(45+edge-bounds.left,Math.min(755-edge-bounds.right,x)),y:py};
}
function skate(x,y){return `<g class="hockey-skate">${path(INK,`M${x-6} ${y-2}h10v2h6v6H${x-8}v-4h2Z`)}${path(ICE,`M${x-8} ${y+4}h18v2H${x-8}Z`)}${path('#607c87',`M${x-4} ${y+2}h8v2h-8Z`)}</g>`;}
function helmet(hx,hy,primary,trim,skin){return `<g class="hockey-helmet">${path(INK,`M${hx-8} ${hy}h12v2h4v4h2v10h-4v4H${hx-8}v-4h-4v-10h2v-4h2Z`)}${path(primary,`M${hx-6} ${hy+2}h10v2h4v4h2v4H${hx-10}v-6h2v-2h2Z`)}${path(trim,`M${hx-6} ${hy+4}h8v2h-8Zm-2 2h2v4h-2Z`)}${path(skin,`M${hx+2} ${hy+12}h8v6H${hx+2}Z`)}${path(INK,`M${hx+6} ${hy+12}h4v2h-4Zm-10 4h6v4h-6Z`)}</g>`;}
function skater(pose,primary,trim,accent,skin){
 const q=POSES[pose]||POSES.ready,[hx,hy]=q.head,[px,py]=q.hip;
 let legs='';for(const points of q.legs){const end=points[2];legs+=joint(points,8,INK)+joint(points,4,primary)+path(trim,`M${end[0]-2} ${end[1]-6}h6v2h-6Z`)+skate(...end);}
 const jersey=path(INK,`M${px-10} ${py-22}h12v-2h10v4h4v6h-4v12h-6v4H${px-12}v-6h-2v-12h4Z`)+path(primary,`M${px-8} ${py-20}h12v-2h6v4h4v4h-4v10h-6v4H${px-10}v-6h-2v-10h4Z`)+path(trim,`M${px-10} ${py-8}h20v4h-20Z`)+path(accent,`M${px-10} ${py-4}h18v2h-18Z`)+path(INK,`M${px-10} ${py-2}h18v8H${px}v-2h-10Z`);
 const arms=q.hands.map((hand,i)=>{const shoulder=[px+(i?8:-8),py-18],elbow=[hand[0]-(i?4:6),hand[1]-4];return joint([shoulder,elbow,hand],8,INK)+joint([shoulder,elbow],4,primary)+path(trim,`M${elbow[0]-2} ${elbow[1]-2}h6v2h-6Z`)+path(INK,`M${hand[0]-2} ${hand[1]-2}h8v8h-8Z`)+path(accent,`M${hand[0]} ${hand[1]}h6v2h-6Z`);}).join('');

 return `<g data-hockey-pose="${pose}">${legs}${jersey}${joint(q.stick,4,INK)}${joint(q.stick,2,WOOD)}${arms}${helmet(hx,hy,primary,trim,skin)}</g>`;
}
const SEQUENCES={
 // Preserve original action beats. The longer tail is read as settling:
 // larger weight shift early, shorter blade/shoulder changes into rest.
 shot:[['strideA',0,120],['strideB',120,100],['crouch',220,100],['windup',320,320],['contact',640,160],['follow',800,380],['coast',1180,390],['glide',1570,360],['coastEdge',1930,420],['coastSet',2350,320],['ready',2670,330]],
 faceoff:[['crouch',0,250],['reach',250,170],['secure',420,220],['resetDot',640,480],['dotRise',1120,580],['dotSet',1700,470],['resetDot',2170,390],['crouch',2560,440]],
 faceoffWinner:[['crouch',0,250],['reach',250,170],['secure',420,280],['strideA',700,240],['glide',940,340],['coastSet',1280,410],['coastEdge',1690,460],['ease',2150,430],['ready',2580,420]],
 check:[['glide',0,180],['brace',180,270],['braceEase',450,520],['braceRide',970,670],['coast',1640,480],['ease',2120,440],['braceSet',2560,440]],
 turnover:[['glide',0,160],['reach',160,200],['secure',360,240],['coast',600,570],['glide',1170,510],['coastEdge',1680,440],['coastSet',2120,400],['ready',2520,480]],
 skate:[['glide',0,120],['strideA',120,180],['glide',300,120],['strideB',420,180],['glide',600,160],['coast',760,450],['glide',1210,470],['coastEdge',1680,440],['coastSet',2120,400],['ready',2520,480]],
 celebrate:[['glide',0,120],['strideA',120,180],['glide',300,120],['strideB',420,180],['glide',600,160],['ready',760,340],['celebrate',1100,100]]
};
export const HOCKEY_POSE_SEQUENCES=Object.freeze(Object.fromEntries(Object.entries(SEQUENCES).map(([k,v])=>[k,Object.freeze(v.map(x=>Object.freeze(x)))])));
function frames(sequence,rest,draw){return `<g class="hockey-pose-rest">${draw(rest)}</g>`+sequence.map(([pose,delay,duration],i)=>`<g class="hockey-pose-frame${i===0?' hockey-pose-first':''}${i===sequence.length-1?' hockey-pose-last':''}" style="--pose-at:${delay}ms;--pose-duration:${duration}ms">${draw(pose)}</g>`).join('');}
export function renderHockeySkater(c,kind='ready',{trim:givenTrim,accent:givenAccent,skin:givenSkin}={}){
 const primary=colour(c,'#7f9ca9'),rgb=primary.slice(1).match(/../g).map(x=>parseInt(x,16)),light=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>165,trim=colour(givenTrim,light?INK:WHITE),accent=colour(givenAccent,trim),skin=colour(givenSkin,'#dba982');
 const mode=['shot','missed'].includes(kind)?'shot':kind==='faceoffWinner'?'faceoffWinner':kind==='faceoff'?'faceoff':['check','blocked'].includes(kind)?'check':['giveaway','takeaway'].includes(kind)?'turnover':kind==='celebrate'?'celebrate':'skate';
 const rest=mode==='faceoff'||mode==='faceoffWinner'?'crouch':mode==='check'?'braceSet':mode==='celebrate'?'celebrate':'ready';
 return `<g class="retro-athlete retro-skater hockey-sprite" data-hockey-sequence="${mode}" shape-rendering="crispEdges">${frames(SEQUENCES[mode],rest,pose=>skater(pose,primary,trim,accent,skin))}</g>`;
}
// Same helmet, skates, palette and pixel grid as on-ice athletes. A larger
// viewport and short alternating stride give the banner its own scale.
export function renderHockeyBannerSkater(color,secondary){
 const primary=colour(color,'#638da1'),rgb=primary.slice(1).match(/../g).map(x=>parseInt(x,16));
 const trim=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>165?INK:WHITE,accent=colour(secondary,trim);
 return `<g class="hockey-skater-glide" data-postgame-pixel-style="rink" transform="translate(47 67) scale(1.22)"><ellipse cx="0" cy="23" rx="25" ry="4" fill="#8db8c2" opacity=".24"/><g class="hockey-banner-stride hockey-banner-first">${skater('strideA',primary,trim,accent,'#dba982')}</g><g class="hockey-banner-stride hockey-banner-second">${skater('strideB',primary,trim,accent,'#dba982')}</g></g>`;
}
function goalie(pose,c){
 const low=pose==='save'||pose==='saveBlock'||pose==='goalieTrack'||pose==='goalieCover';
 const [dy,gloveY,blockerY]=({goalieGather:[6,-10,8],goalieSquare:[4,-12,6],goalieSettle:[2,-16,4],goalieQuiet:[0,-20,2],goalieTrack:[5,-18,4],saveBlock:[4,-14,0],save:[4,-14,0],goalieCover:[10,4,12]})[pose]||[0,-22,0];
 const pads=low?path(INK,'M-18-2h12v8H2v6h-2v8h-26v-6h4V6h4Zm24 0h12v8h6v8h4v6H2v-8h4Z')+path(WHITE,'M-16 0h8v8H0v4h-2v6h-20v-2h4V6h2Zm24 0h8v8h6v8h2v2H4v-4h4Z')+path(c,'M-18 10h16v2h-16Zm24 0h16v2H6Z'):path(INK,'M-18-2h16v24h-22v-8h4V4h2Zm22 0h16v6h2v10h4v8H4Z')+path(WHITE,'M-16 0h12v20h-18v-4h4V6h2Zm22 0h12v6h2v10h4v4H6Z')+path(c,'M-16 4h12v2h-12Zm-4 10h16v2h-16Zm26-10h12v2H6Zm0 10h16v2H6Z');
 return `<g data-hockey-pose="${pose}">${pads}<g transform="translate(0 ${dy})">${path(INK,'M-14-28h26v2h6v6h2V0h-8v4H-12V0h-10v-20h4v-6h2Z')}${path(c,'M-12-26h22v2h6v6h2v14h-8v6H-10v-6h-10v-14h6v-6h2Z')}${path(WHITE,'M-18-12h34v4h-34Z')}${path(INK,'M-8-46H6v2h4v4h2v14H8v4H-8v-4h-4v-14h2v-4h2Z')}${path(WHITE,'M-6-44H4v2h4v6h2v10H6v4H-6v-4h-4v-10h2v-6h2Z')}${path(c,'M-6-42H4v2H-6Zm-2 4h2v10h-2Zm14 0h2v10H6Z')}${path(INK,'M-6-36H6v2H-6Zm0 6H6v2H-6Zm2-8h2v14h-2Zm6 0h2v14H2Z')}</g><g class="hockey-catcher">${path(INK,`M-22 ${gloveY}h8v12h-4v6h-12v-14h4v-2h4Z`)}${path(WHITE,`M-22 ${gloveY+2}h6v8h-4v6h-8v-10h4v-2h2Z`)}${path('#8d9f9d',`M-26 ${gloveY+8}h8v2h-8Z`)}</g><g class="hockey-blocker"${blockerY?` transform="translate(0 ${blockerY})"`:''}>${path(INK,'M16-18h12V2H16Z')}${path(WHITE,'M18-16h8V0h-8Z')}${path(c,'M20-14h4v10h-4Z')}</g>${path(INK,'M26-2h4v22H8v-6h18Z')}${path(WOOD,'M26 0h2v18H10v-2h16Z')}</g>`;
}
export function renderHockeyGoalie(c,{anticipate=false,beaten=false,assumedSave=false,cover=false}={}){const primary=colour(c,'#7f9ca9');const sequence=cover?
 [['set',0,240],['goalieGather',240,420],['goalieCover',660,2340]]:beaten?
 [['set',0,320],['goalieSquare',320,380],['goalieGather',700,300],['saveBlock',1000,390],['goalieTrack',1390,380],['goalieQuiet',1770,830],['set',2600,400]]:anticipate?
 [['set',0,320],['goalieSquare',320,320],['goalieGather',640,400],['goalieTrack',1040,380],['goalieGather',1420,350],['goalieSquare',1770,430],['goalieQuiet',2200,400],['set',2600,400]]:
 [['set',0,320],['goalieSquare',320,500],['goalieGather',820,420],[assumedSave?'saveBlock':'save',1240,380],['goalieGather',1620,390],['goalieQuiet',2010,530],['set',2540,460]];return `<g class="retro-athlete retro-goalie hockey-sprite" data-hockey-sequence="${cover?'cover':'save'}" shape-rendering="crispEdges">${frames(sequence,cover?'goalieCover':'set',pose=>goalie(pose,primary))}</g>`;}

// Officials use the skaters' helmet, 2px joint lattice, skates and pose player.
// Stripes, orange bands and an original whistle separate them from both teams.
const OFFICIALS={
 refSet:{head:[4,-38],hip:[-2,-2],knees:[[-14,8],[12,8]],feet:[[-14,18],[12,18]],hands:[[-18,-4],[16,-4]]},
 refStride:{head:[8,-36],hip:[-4,-4],knees:[[-16,6],[12,6]],feet:[[-24,12],[10,18]],hands:[[-20,-8],[20,-8]]},
 refBrake:{head:[8,-34],hip:[-4,-2],knees:[[-14,8],[10,8]],feet:[[-18,18],[14,18]],hands:[[-18,-8],[18,-12]]},
 refRaise:{head:[4,-36],hip:[-2,-2],knees:[[-12,8],[12,8]],feet:[[-14,18],[12,18]],hands:[[-16,-6],[16,-14]]},
 refWhistle:{head:[4,-38],hip:[-2,-2],knees:[[-12,8],[12,8]],feet:[[-14,18],[12,18]],hands:[[-16,-6],[14,-24]]},
 refLower:{head:[4,-36],hip:[-2,-2],knees:[[-14,8],[12,8]],feet:[[-16,18],[12,18]],hands:[[-18,-6],[16,-12]]},
 refEase:{head:[6,-34],hip:[-2,0],knees:[[-14,8],[12,8]],feet:[[-16,18],[12,18]],hands:[[-18,-4],[18,-4]]},
 refCoast:{head:[8,-34],hip:[0,0],knees:[[-12,8],[14,8]],feet:[[-18,18],[16,18]],hands:[[-20,-6],[22,-8]]},
 refSquare:{head:[6,-36],hip:[-2,-2],knees:[[-14,8],[12,8]],feet:[[-16,18],[14,18]],hands:[[-18,-6],[18,-6]]},
 refQuiet:{head:[4,-36],hip:[-2,-2],knees:[[-14,8],[12,8]],feet:[[-14,18],[12,18]],hands:[[-18,-4],[16,-4]]}
};
// Original pixel-art poses for two confirmed linesperson calls: the icing
// chest cross and a schematic directional point after the offside whistle.
OFFICIALS.refIcing={...OFFICIALS.refSquare,hands:[[9,-11],[-9,-8]]};
OFFICIALS.refOffside={...OFFICIALS.refSquare,hands:[[-15,-5],[35,-17]]};
const REF_SEQUENCE=[['refStride',0,190],['refBrake',190,170],['refRaise',360,290],['refWhistle',650,250],['refLower',900,250],['refCoast',1150,570],['refEase',1720,450],['refSquare',2170,350],['refQuiet',2520,260],['refSet',2780,220]];
function official(pose){
 const q=OFFICIALS[pose],[hx,hy]=q.head,[x,y]=q.hip,grey='#52656e',paper='#f3f5e9',orange='#ea943e',skin='#dba982';
 const legs=q.feet.map((foot,i)=>{const points=[[x+(i?6:-6),y+2],q.knees[i],foot];return joint(points,8,INK)+joint(points,4,grey)+skate(...foot);}).join('');
 const arms=q.hands.map((hand,i)=>{const shoulder=[x+(i?10:-8),y-18],elbow=[hand[0]+(i?0:2),hand[1]+(i&&pose==='refWhistle'?8:-4)];return `<g${i?' class="retro-ref-whistle-hand"':''}>${joint([shoulder,elbow,hand],8,INK)}${joint([shoulder,elbow],4,paper)}${path(orange,`M${elbow[0]} ${elbow[1]}h4v4h-4Z`)}${path(skin,`M${hand[0]} ${hand[1]}h4v4h-4Z`)}</g>`;}).join('');
 const jersey=path(INK,`M${x-12} ${y-22}h24v2h4v6h-2v16H${x-12}v-4h-2v-14h2Z`)+path(paper,`M${x-10} ${y-20}h22v4h2v14H${x-10}Z`)+path(INK,`M${x-8} ${y-20}h4v18h-4Zm8 0h4v18h-4Zm8 0h4v18h-4Z`);
 const whistle=pose==='refWhistle'?path(INK,`M${hx+8} ${hy+16}h8v4h-8Z`)+path(ICE,`M${hx+12} ${hy+16}h4v2h-4Z`):'';
 return `<g data-hockey-pose="${pose}">${legs}${arms}<g class="hockey-ref-stripes">${jersey}</g>${helmet(hx,hy,INK,grey,skin)}${whistle}</g>`;
}
OFFICIALS.refPenalty={...OFFICIALS.refSet,hands:[[-18,-5],[13,-49]]};
OFFICIALS.refFrozen={...OFFICIALS.refSquare,hands:[[-11,-4],[14,-24]]};
OFFICIALS.refTimeout={...OFFICIALS.refSquare,hands:[[5,-36],[4,-23]]};
export function renderHockeyReferee(reason=null){
 const signals={Icing:'refIcing',Offside:'refOffside',Penalty:'refPenalty','Goalie Stopped':'refFrozen','Puck Frozen':'refFrozen',Timeout:'refTimeout','TV Timeout':'refTimeout','Official Timeout':'refTimeout'};
 const signal=Object.hasOwn(signals,reason)?signals[reason]:null;
 const seq=signal?[...REF_SEQUENCE.slice(0,5),[signal,1150,1020],...REF_SEQUENCE.slice(7)]:REF_SEQUENCE;
 return `<g class="retro-referee" shape-rendering="crispEdges"><ellipse cx="0" cy="20" rx="23" ry="5" fill="#244655" opacity=".18"/><g class="hockey-sprite" data-hockey-sequence="official"${signal?` data-ref-signal="${signal}"`:''}>${frames(seq,'refSet',official)}</g><g class="retro-ref-whistle-cue">${path('#315363','M22-36h4v-6h-4Zm8 4h6v-4h-6Zm-2-10h4v-4h-4Z')}</g></g>`;
}

// Two planted celebration poses with different stick heights, no reported route.
export function renderHockeyGoalCheer(color){
 const primary=colour(color,'#315767'),rgb=primary.slice(1).match(/../g).map(x=>parseInt(x,16)),trim=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>165?INK:WHITE;
 return `<g class="hockey-goal-cheer" clip-path="url(#rink-bounds)" aria-hidden="true"><g transform="translate(365 157)"><ellipse cx="0" cy="23" rx="26" ry="4" fill="#315363" opacity=".22"/><g class="hockey-cheer-up">${skater('celebrate',primary,trim,trim,'#dba982')}</g><g class="hockey-cheer-reset">${skater('dotRise',primary,trim,trim,'#dba982')}</g></g><g transform="translate(440 174) scale(-.86 .86)"><ellipse cx="0" cy="23" rx="26" ry="4" fill="#315363" opacity=".22"/><g class="hockey-cheer-up">${skater('celebrate',primary,trim,trim,'#dba982')}</g><g class="hockey-cheer-reset">${skater('dotRise',primary,trim,trim,'#dba982')}</g></g></g>`;
}

