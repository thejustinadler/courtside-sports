import {wbaCutoutKey} from './boxing-view.mjs';
import {open,mkdir,writeFile,rename,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';

// See docs/PBC-PORTRAITS-PRIVATE.md. Deliberately tied to this card and disabled
// unless a private, direct LAN owner explicitly enables it.
const cardId='pbc-391735';

export const PBC_PORTRAITS=new Map([
  ['david-benavidez', 'David Benavidez', '4aba3fc888ee93f3cde4973531752889dcd63818', 'dce4926fb234ca59637e11d97cbada5387e567931417f0d54cdc1949a683015b'],
  ['michal-cieslak', 'Michal Cieslak', '4286c4d1273f60d17da69e715a17a167548a3a01', '6c20e51d2285d01439bc58eaa67c2c0e1904ba73132a174cc7a2202626988271'],
  ['vergil-ortiz-jr', 'Vergil Ortiz Jr.', '79019b3e86597ad9da1dde2c341d4a55873a4810', 'be6fc680c11d374f6292ee8f4e7b113000585e9b5e9fa8817c08356cfdaa19be'],
  ['brian-mendoza', 'Brian Mendoza', 'e0df049dd3b3cb6652f0441d91415d2cd6fb7e21', '5ca8d5e86baf2df4b0a9802ba9911c9ef18de3ca365f4b6a974b0a30734eec60'],
  ['emiliano-vargas', 'Emiliano Vargas', '7399bd2f54c0b19a9bcc23f72f1967ab8d7f9c26', 'f0b9b581e90bd03274dd5a338fed5955890d16f9d0b361819926328af40ec2b1'],
  ['omar-juarez', 'Omar Juarez', '8ad3cc6583b4a27c8011118f97b1a223595ee6c7', '4e74af4d3eee0efe4f5bc9a97bbd3bfc42814f440322319f27f5029e69886599'],
  ['nikita-tszyu', 'Nikita Tszyu', '6b7f9f2509eaa9cf1cdaf74d529b974c3aee58c7', 'ccffe00a5afd312e46a63505087ee555d25055fc68fd2a49f6811d3080ed94aa'],
  ['roberto-valenzuela-jr', 'Roberto Valenzuela Jr.', 'fbb6ed0851c5091eca9066accb3ffbfc7f6b8a48', '14630900366e5c468d3786af9f971690e6b75b5d73cb153fd3ca74e5803de3fb'],
  ['marco-romero', 'Marco Romero', '48a9f6ff2556b9e7eaa84a4b54a6aebdf6051e25', '6eacf49cbeeba58cbb4aadb46d910b877ddd6a167818ea689596c2f1245a4b94'],
  ['cruse-stewart', 'Cruse Stewart', '3788b6f69fe14bced59f34c562e45090c603e8a9', '4afe1de5cb6d37306fbd069f94c8046f183e44507b9318e76544d4e310c7cd87'],
  ['elijah-garcia', 'Elijah Garcia', '2bc71660237a9e73ea1b7d7680667566bb425195', '168283edf365b1b64198f01c5e1e7e793b1c3f8f2d6b0f7d3e70162bf16b4f52'],
  ['luis-nunez', 'Luis Nunez', 'b5b0fc990fed9524e97e7f51caccfd05fdb6384d', '45b75fa886f85588e2e3c085d2fcb51bee0ebae4938ee5ab60da72aa27fde5a1'],
].map(([id,name,hash,sha256])=>[id,{name,sha256,filename:id+'.jpg',sourceUrl:`https://content.premierboxingchampions.com/images/${hash}-896x504/360x360-r196-0-504-504-crop.webp`}]));
const routes=new Map([...PBC_PORTRAITS].map(([id,entry])=>['/boxing-portraits/'+cardId+'/'+entry.filename,id]));

export async function readPbcPortrait(filePath,directory){
 const id=routes.get(filePath);
 if(!id||!directory)return null;
 const {filename,sha256}=PBC_PORTRAITS.get(id);
 try{
   const handle=await open(path.join(directory,filename));
   try{
     const info=await handle.stat();
     if(!info.isFile()||info.size<20||info.size>512_000)return null;
     const data=await handle.readFile();
     return data.length===info.size&&data.subarray(0,3).toString('hex')==='ffd8ff'&&data.subarray(-2).toString('hex')==='ffd9'&&createHash('sha256').update(data).digest('hex')===sha256?data:null;
   }finally{await handle.close();}
 }catch{return null;}
}
export async function attachPbcPortraits(games,directory){
 await Promise.all(games.flatMap(game=>game.eventId===cardId&&game.status==='scheduled'
   ? game.teams.map(async team=>{
     const selected=PBC_PORTRAITS.get(team.id);
     if(!selected||selected.name!==team.name)return;
     const image='/boxing-portraits/'+cardId+'/'+selected.filename;
     if(await readPbcPortrait(image,directory))team.image=image;
   }) : []));
}

// Only promoter cards with explicit permission and verified unique sources belong here.
// Adding an approved card configures its inputs; downloads and cache writes are automatic.
const approvedPortraitCards=new Map([[cardId,{sourceUrl:'https://www.premierboxingchampions.com/events/391735',
  expiresAt:Date.parse('2026-12-08T06:00:00Z'),fighters:PBC_PORTRAITS}]]);
// WBA personal-use permission confirmed by the owner on Nov. 30, 2026.
const wbaEntries=[
 ['david-benavidez','David Benavidez',3935,'david-benavidez.jpg'],
 ['michal-cieslak','Michal Cieslak',10607,'michal-cieslak.jpeg'],
 ['vergil-ortiz-jr','Vergil Ortiz Jr.',5678,'vergil-ortizjr.png'],
 ['brian-mendoza','Brian Mendoza',9158,'brian-mendoza.jpeg'],
 ['emiliano-vargas','Emiliano Vargas',17980,'emiliano-vargas.jpg'],
 ['omar-juarez','Omar Juarez',10696,'omar-juarez.jpeg'],
 ['nikita-tszyu','Nikita Tszyu',20898,'nikita-tszyu.jpg'],
 ['roberto-valenzuela-jr','Roberto Valenzuela Jr.',12273,'roberto-valenzuelajr.jpg'],
 ['marco-romero','Marco Romero',21113,'marco-romero.jpg'],
 ['elijah-garcia','Elijah Garcia',12787,'elijah-garcia.jpg'],
 ['thomas-otoole','Thomas O’Toole',19710,'thomas-otoole.jpg'],
 ['luis-nunez','Luis Nunez',10120,'luisreynaldo-nunez.jpg'],
 ['toshiki-shimomachi','Toshiki Shimomachi',18061,'toshiki-shimomachi.JPG'],
];
const wbaCards=new Map([[cardId,{...approvedPortraitCards.get(cardId),fighters:new Map(wbaEntries.map(([id,name,profileId,filename])=>[id,
 {name,profileId,sourceUrl:'https://wbaboxing.com/photos/boxers/'+filename,mime:/\.png$/i.test(filename)?'image/png':'image/jpeg'}]))}]]);
const WBA_URL=/^https:\/\/wbaboxing\.com\/photos\/boxers\/[a-z0-9-]+\.(?:jpe?g|png)$/i;
const MAX_AUTO_BYTES=512_000, RETRY_MS=60*60*1000;
const CDN_URL=/^https:\/\/content\.premierboxingchampions\.com\/images\/[a-f\d]{40}-\d{2,4}x\d{2,4}\/360x360-r\d{1,4}-\d{1,4}-\d{1,4}-\d{1,4}-crop\.webp$/;
const autoPortraitPath=(eventId,fighterId,ext)=>'/boxing-portraits/'+eventId+'/'+fighterId+'.'+ext;
function verifiedWebp(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<24||bytes.length>MAX_AUTO_BYTES)return false;
 return bytes.toString('ascii',0,4)==='RIFF'&&bytes.readUInt32LE(4)+8===bytes.length&&
   bytes.toString('ascii',8,12)==='WEBP'&&/^(?:VP8 |VP8L|VP8X)$/.test(bytes.toString('ascii',12,16));
}
export function portraitMime(bytes){
 if(verifiedWebp(bytes))return 'image/webp';
 if(!Buffer.isBuffer(bytes)||bytes.length<24||bytes.length>MAX_AUTO_BYTES)return null;
 if(bytes.subarray(0,3).toString('hex')==='ffd8ff'&&bytes.subarray(-2).toString('hex')==='ffd9')return 'image/jpeg';
 if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.toString('ascii',12,16)==='IHDR'&&
    bytes.subarray(-8).toString('hex')==='49454e44ae426082')return 'image/png';
 return null;
}
async function boundedPortrait(response,mime){
 if(!response.ok||response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==mime||
    Number(response.headers.get('content-length'))>MAX_AUTO_BYTES||!response.body){
   await response.body?.cancel().catch(()=>{});return null;
 }
 const reader=response.body.getReader(),chunks=[];
 try{
  let size=0;
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>MAX_AUTO_BYTES){await reader.cancel().catch(()=>{});return null;}
   chunks.push(Buffer.from(value));
  }
  const bytes=Buffer.concat(chunks,size);
  return portraitMime(bytes)===mime?bytes:null;
 }finally{reader.releaseLock();}
}

export class PbcPortraitCache{
 constructor({fetcher=fetch,dataDir,now=()=>Date.now(),source='pbc'}={}){
  this.source=source==='wba'?'wba':'pbc';
  this.cards=this.source==='wba'?wbaCards:approvedPortraitCards;
  this.ext=this.source==='wba'?'portrait':'webp';
  this.fetcher=fetcher;this.dataDir=dataDir;this.now=now;this.cache=new Map();this.jobs=new Map();
 }
 filename(eventId,team){
  return path.join(this.dataDir,'boxing-'+this.source+'-auto',eventId,createHash('sha256').update(team.sourceUrl).digest('hex')+'.'+this.ext);
 }
 async load(eventId,team){
  const mime=team.mime??'image/webp';
  if(!(this.source==='wba'?WBA_URL:CDN_URL).test(team.sourceUrl)||/(?:^|\/)no-image/i.test(team.sourceUrl))return {bytes:null,blocked:false};
  const file=this.filename(eventId,team);
  try{
   const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
   try{
    const info=await handle.stat();
    if(info.isFile()&&info.size<=MAX_AUTO_BYTES){
     const bytes=await handle.readFile();
     if(portraitMime(bytes)===mime)return {bytes,blocked:false};
    }
   }finally{await handle.close();}
  }catch{/* Cold or invalid cache: try the exact, approved origin once. */}
  const response=await this.fetcher(team.sourceUrl,{redirect:'error',signal:AbortSignal.timeout(6000)});
  if(response.status===401||response.status===403||response.status===429){
   await response.body?.cancel().catch(()=>{});
   return {bytes:null,blocked:true};
  }
  const bytes=await boundedPortrait(response,mime);
  if(!bytes)return {bytes:null,blocked:false};
  try{
   await mkdir(path.dirname(file),{recursive:true,mode:0o700});
   const temporary=file+'.'+randomUUID();
   try{await writeFile(temporary,bytes,{mode:0o600,flag:'wx'});await rename(temporary,file);}
   finally{await unlink(temporary).catch(()=>{});}
  }catch{/* The verified in-memory copy is sufficient for this session. */}
  return {bytes,blocked:false};
 }
 apply(games){
  for(const [eventId,card] of this.cards){
   if(this.now()>=card.expiresAt){
    for(const id of card.fighters.keys())this.cache.delete(autoPortraitPath(eventId,id,this.ext));
    continue;
   }
   const candidates=new Map();
   for(const game of games){
    if(game?.league!=='BOXING'||game.boxingCurated!==true||game.boxingPromotionId!=='pbc'||game.status!=='scheduled'||game.eventId!==eventId||game.sourceUrl!==card.sourceUrl)continue;
    for(const team of game.teams||[]){
     const official=card.fighters.get(team.id);
     if(!official||official.name!==team.name||team.image)continue;
     const route=autoPortraitPath(eventId,team.id,this.ext);
     if(this.cache.get(route)?.bytes){
      team.image=route;
      // Origin links here are already public WBA files, not copies from our cache.
      if(this.source==='wba'&&WBA_URL.test(official.sourceUrl)){
       team.boxingPortraitOrigin=official.sourceUrl;
       const key=wbaCutoutKey(eventId,team.id,official.sourceUrl,this.cache.get(route).sha256);
       if(key)team.boxingPortraitCutoutKey=key;
      }
     }
     else if(this.now()>=(this.cache.get(route)?.retryAt??0))candidates.set(route,official);
    }
   }
   if(!candidates.size||this.jobs.has(eventId))continue;
   this.jobs.set(eventId,this.warm(eventId,candidates).catch(()=>{}).finally(()=>this.jobs.delete(eventId)));
  }
 }
 async warm(eventId,candidates){
  for(const [route,team] of candidates){
   const {bytes,blocked}=await this.load(eventId,team).catch(()=>({bytes:null,blocked:false}));
   this.cache.set(route,{bytes,sha256:this.source==='wba'&&bytes?createHash('sha256').update(bytes).digest('hex'):null,retryAt:bytes?Infinity:this.now()+RETRY_MS});
   if(blocked){
    // One transparent attempt is enough after an access denial or rate-limit.
    for(const other of candidates.keys())if(!this.cache.has(other))this.cache.set(other,{bytes:null,retryAt:this.now()+RETRY_MS});
    break;
   }
  }
 }
 read(route){
  const m=/^\/boxing-portraits\/(pbc-\d+)\/([a-z0-9-]+)\.(webp|portrait)$/.exec(route);
  const card=m&&m[3]===this.ext&&this.cards.get(m[1]);
  return card&&this.now()<card.expiresAt&&card.fighters.has(m[2])?this.cache.get(route)?.bytes??null:null;
 }
}

// WBA approved the owner's private use. Only explicit alt-name matches on its
// official pages may enrich the display. These are public source URLs, never
// exposed as a generic fetch endpoint or substituted for TBRB ratings.
const directoryUrls=['https://www.wbaboxing.com/wba-ranking','https://www.wbaboxing.com/wba-fights-schedule'];
const directoryName=name=>String(name??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function attributes(tag){return Object.fromEntries([...tag.matchAll(/\s(src|alt)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(([,k,a,b])=>[k.toLowerCase(),a??b]));}
export function parseWbaPortraitDirectory(html){
 if(typeof html!=='string'||html.length>850_000)return [];
 return [...html.matchAll(/<img\b[^>]{1,1000}>/gi)].flatMap(([tag])=>{
  const {src,alt}=attributes(tag);
  const key=directoryName(alt);
  return key.split(' ').length>=2&&WBA_URL.test(src??'')&&!/\/no-image\./i.test(src)?[[key,src]]:[];
 });
}
const seedDirectory=[
 ['oleksandr usyk','oleksandr-usyk.jpg'],['daniel dubois','daniel-dubois.jpg'],['agit kabayel','agit-kabayel.jpg'],['filip hrgovic','filip-hrgovic.jpg'],
 ['conah walker','conah-walker.png'],['alexis rocha','alexis-rocha.jpeg'],['anthony joshua','anthony-joshua.png'],['tyson fury','tyson-fury.jpg'],
 ['dmitry bivol','dmitry-bivol.png'],['callum smith','callum-smith.png'],['jaron ennis','jaron-ennis.jpg'],
 ...[["moses itauma","moses-itauma.jpg"],["efe ajagba","efe-efe.jpeg"],["cheavon clarke","cheavon-clarke.jpg"],["gilberto ramirez","gilberto-ramirez.jpeg"],["robin sirwan safar","robin-sirwansafar.jpg"],["najee lopez","najee-lopez.jpg"],["radivoje kalajdzic","radivoje-kalajdzic.png"],["lerrone richards","lerrone-richards.jpg"],["umar dzambekov","umar-dzambekov.jpg"],["darius fulghum","darius-fulghum.png"],["hamzah sheeraz","hamzah-sheeraz.jpg"],["diego pacheco","diego-pacheco.jpg"],["denzel bentley","denzel-bentley.png"],["vito mielnicki jr","vito-mielnickijr.png"],["andreas katzourakis","andreas-katzourakis.jpg"],["pavel sosulin","pavel-sosulin.jpg"],["abass baraou","abass-baraou.jpg"],["xander zayas","xander-zayas.jpeg"],["israil madrimov","israil-israil.png"],["rolando romero","rolando-romero.jpg"],["brian norman jr","brian-normanjr.jpg"],["abel ramos","abel-abel.png"],["jhon orobio","jhon-orobio.jpg"],["jose valenzuela","jose-valenzuela.png"],["eridson garcia","eridson-garcia.jpg"],["lucas bahdi","lucas-bahdi.jpg"],["andres cortes","andres-cortes.jpg"],["brandon figueroa","brandon-figueroa.jpg"],["ramon cardenas","ramon-cardenas.png"],["junto nakatani","junto-nakatani.png"],["angel barrientes","angel-barrientes.jpg"],["alex vallecillo","alexmoises-vallecillogonzalez.jpg"],["yukinori oguni","yukinori-oguni.jpeg"],["jose tito sanchez","josetito-sanchez.jpg"],["tenshin nasukawa","tenshin-nasukawa.jpg"],["seiya tsutsumi","seiya-tsutsumi.jpg"],["antonio vargas","antonio-vargas.png"],["tomoya tsuboi","tomoya-tsuboi.jpg"],["joselito velazquez","joselito-velazquez.jpg"],["carlos canizales","carlos-canizales.jpg"],["masataka taniguchi","masataka-taniguchi.jpg"],["vic saludar","victorio-saludar.png"],["dianxing zhu","dianxing-zhu.jpg"],["joey canoy","joey-canoy.png"]],
].map(([name,file])=>[name,'https://wbaboxing.com/photos/boxers/'+file]);
function mergeWbaDirectories(sources){
 const names=new Map(),urls=new Map();
 for(const [name,url] of sources.flat()){
  if(!names.has(name))names.set(name,new Set());
  if(!urls.has(url))urls.set(url,new Set());
  names.get(name).add(url);urls.get(url).add(name);
 }
 return new Map([...names].flatMap(([name,options])=>{
  const url=options.values().next().value;
  return options.size===1&&urls.get(url).size===1?[[name,url]]:[];
 }));
}
async function directoryHtml(fetcher,url){
 const r=await fetcher(url,{signal:AbortSignal.timeout(6500),redirect:'error',headers:{Accept:'text/html'}});
 if(!r.ok){await r.body?.cancel().catch(()=>{});return {blocked:[401,403,429].includes(r.status)};}
 if(!r.body||!/^text\/html\b/i.test(r.headers.get('content-type')??'')||Number(r.headers.get('content-length'))>850_000){await r.body?.cancel().catch(()=>{});return {};}
 const reader=r.body.getReader(),d=new TextDecoder();let bytes=0,html='';
 try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>850_000){await reader.cancel();return {};}html+=d.decode(value,{stream:true});}return {html:html+d.decode()};}
 finally{reader.releaseLock();}
}
export class WbaDisplayPortraits {
 constructor({fetcher=fetch,now=Date.now}={}){
  this.fetcher=fetcher;this.now=now;this.lists=new Map();this.next=0;this.job=null;
  this.seed=[...seedDirectory,...wbaEntries.map(([,name,,file])=>[directoryName(name),'https://wbaboxing.com/photos/boxers/'+file])];
  this.lookup=mergeWbaDirectories([this.seed]);
 }
 async refresh(){
  let next=12*3600_000;
  for(const url of directoryUrls){
   try{
    const r=await directoryHtml(this.fetcher,url);
    if(r.blocked){next=24*3600_000;break;}
    const entries=parseWbaPortraitDirectory(r.html);
    if(entries.length>=5)this.lists.set(url,entries);
    else next=30*60_000;
   }catch{next=30*60_000;}
  }
  this.lookup=mergeWbaDirectories([this.seed,...this.lists.values()]);
  this.next=this.now()+next;
 }
 enrich(feed,{waitForRefresh=false}={}){
  if(this.now()>=this.next&&!this.job)this.job=this.refresh().finally(()=>{this.job=null;});
  return waitForRefresh&&this.job?this.job.then(()=>this.withPortraits(feed)):this.withPortraits(feed);
 }
 withPortraits(feed){
  const mark=(row)=>{
   const src=this.lookup.get(directoryName(row?.name));
   return src?{...row,boxingDirectoryPhoto:src}:row;
  };
  const patch=dataset=>dataset?.league==='BOXING'&&dataset.kind==='rankings'?
   {...dataset,rows:(dataset.rows??[]).map(mark),groups:(dataset.groups??[]).map(g=>({...g,rows:(g.rows??[]).map(mark)}))}:dataset;
  const content=feed.content?{...feed.content,datasets:feed.content.datasets?.map(patch),leaderboardDatasets:feed.content.leaderboardDatasets?.map(patch)}:feed.content;
  return {...feed,content,games:(feed.games??[]).map(g=>g?.league==='BOXING'&&g.status==='scheduled'&&g.boxingPromotionId==='matchroom'&&!g.scoreboardStale&&!g.displayFrozen&&!g.selectedSnapshot?{...g,teams:g.teams.map(mark)}:g)};
 }
}
