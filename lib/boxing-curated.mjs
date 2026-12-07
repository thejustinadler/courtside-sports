import {readFile,stat,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {normalizeBoxingCard} from './boxing.mjs';
import {CARD,attachPbcBoxingIdentity} from './boxing-pbc.mjs';
import {attachPbcPortraits} from './boxing-pbc-portraits.mjs';
import {validScheduleDate} from './schedule.mjs';

const stop=Date.parse('2026-12-08T06:00:00Z');
export async function readBoxingGames(dataDir,now,{privatePbcPortraits=false}={}){
 if(now<Date.parse(CARD.checkedAt)||now>=stop)return {games:[],fetchedAt:null,error:null};
 let updates=[];
 if(dataDir){
   try{
     const file=path.join(dataDir,'boxing-results.json');
     if((await stat(file)).size>32_768)throw Error('Oversized results');
     const raw=JSON.parse(await readFile(file,'utf8'));
     if(!Array.isArray(raw)||raw.length>20||raw.some(u=>u?.state!=='final'))throw Error('Invalid results');
     updates=raw;
   }catch(e){if(e.code!=='ENOENT')return {games:[],fetchedAt:null,error:'Curated boxing results require review.'};}
 }
 const card=normalizeBoxingCard(CARD,{updates,now,curated:true});
 if(card)attachPbcBoxingIdentity(card.games);
 if(privatePbcPortraits&&card&&dataDir)await attachPbcPortraits(card.games,path.join(dataDir,'boxing-pbc-portraits'));
 return {games:card?.games??[],fetchedAt:CARD.checkedAt,error:null};
}

export const MATCHROOM_SCHEDULE='https://www.matchroomboxing.com/events/';
const PAGE=/^https:\/\/www\.matchroomboxing\.com\/events\/([a-z0-9][a-z0-9-]{0,60})\/$/;
const torontoDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'});
const REFRESH=6*60*60*1000, RETRY=30*60*1000, MAX_CACHE=72*60*60*1000, MAX_HTML=750_000;
const entity={amp:'&',apos:"'",quot:'"',nbsp:' ',rsquo:'’',lsquo:'‘',ndash:'–',mdash:'—',eacute:'é',oacute:'ó',aacute:'á',uacute:'ú',iacute:'í',ntilde:'ñ'};
const clean=(s='')=>s.replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
 if(!key.startsWith('#'))return entity[key.toLowerCase()]??all;
 const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
 return n>31&&n<=0x10ffff?String.fromCodePoint(n):all;
}).replace(/\s+/g,' ').trim();
const section=(html,key)=>html.match(new RegExp('<section\\b[^>]*class=["\'][^"\']*\\b'+key+'\\b[^"\']*["\'][^>]*>([\\s\\S]*?)<\\/section>','i'))?.[1]??null;
const field=(html,tag,key)=>clean(html.match(new RegExp('<'+tag+'\\b[^>]*class=["\']'+key+'["\'][^>]*>([\\s\\S]*?)<\\/'+tag+'>','i'))?.[1]);
const sourceDate=value=>{
 const m=value.match(/^(?:[a-z]+ )?(\d{1,2}) ([a-z]+) (\d{4})$/i);
 const month=m&&'january february march april may june july august september october november december'.split(' ').indexOf(m[2].toLowerCase())+1;
 const date=month&&m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return validScheduleDate(date)?date:null;
};
const fighterId=name=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,20);
const looksPending=name=>/^(?:tba|tbc|tbd|unknown|opponent|to be (?:confirmed|announced|determined))\b/i.test(name);
const cancelled=s=>/\b(?:cancelled|canceled|postponed|abandoned)\b/i.test(s);

export function readMatchroomSchedule(html){
 const upcoming=section(html,'events-upcoming');
 if(!upcoming||!/<h2[^>]*>\s*Upcoming\s*<\/h2>/i.test(upcoming))return null;
 const rows=upcoming.split(/<div\s+class=["']fight-card["'][^>]*>/i).slice(1);
 if(!rows.length)return /\bno upcoming (?:events|fights)\b/i.test(clean(upcoming))?[]:null;
 if(rows.length>30)return null;
 const cards=new Map();
 for(const row of rows){
   const href=row.match(/<a\s[^>]*href=["']([^"']+)["'][^>]*>\s*<span>\s*See event\s*<\/span>/i)?.[1];
   if(!href||!PAGE.test(href))return null;
   const status=field(row,'span','event-status')||field(row,'p','event-status');
   if(cancelled(status))continue;
   cards.set(href,{url:href,venue:field(row,'span','location')||null});
 }
 return [...cards.values()];
}

function readMatchroomPair(block,event){
 const fighters=[],kos=[];
 const anchors=[...block.matchAll(/<div\s+class=["']boxer-([12])["'][^>]*>/gi)];
 if(anchors.length!==2||anchors[0][1]!=='1'||anchors[1][1]!=='2')return null;
 for(const [i,anchor] of anchors.entries()){
   const side=block.slice(anchor.index+anchor[0].length,anchors[i+1]?.index??block.length);
   const heading=side.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]||'';
   const name=[...heading.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)].map(m=>clean(m[1])).join(' ').trim();
   if(looksPending(name)||cancelled(name))return false;
   if(!name||name.length>100||/&[a-z]+;/i.test(name)||!fighterId(name))return null;
   const record=Object.fromEntries([...side.matchAll(/<p>\s*<span>\s*(W|L|D|KO)\s*<\/span>\s*(\d{1,3})\s*<\/p>/gi)].map(m=>[m[1].toUpperCase(),Number(m[2])]));
   kos.push(Number.isInteger(record.KO)?record.KO:null);
   fighters.push({name,id:fighterId(name),record:['W','L','D'].every(k=>Number.isInteger(record[k]))?[record.W,record.L,record.D].join('-'):null});
 }
 if(fighters[0].id===fighters[1].id)return null;
 const info=field(block,'p','additional-information');
 if(cancelled(info))return false;
 const rounds=Number(info.match(/\b(\d{1,2})\s*(?:-| )?\s*rounds?\b/i)?.[1])||null;
 const tape=[['Record',...fighters.map(f=>f.record)],['Knockouts',...kos]].filter(row=>row[1]!==null&&row[2]!==null);
 return {id:digest([event,...fighters.map(f=>f.id).sort()].join('|')),fighters,rounds,tape};
}

export function readMatchroomEvent(html,listing,now){
 const slug=PAGE.exec(listing?.url||'')?.[1],hero=section(html,'single-event-hero'),undercard=section(html,'undercard');
 if(!slug||!hero)return null;
 const canonical=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1];
 if(canonical!==listing.url)return null;
 const date=sourceDate(field(hero,'p','date')), status=field(hero,'p','event-status')||field(hero,'span','event-status');
 if(cancelled(status))return false;
 if(!date)return null;
 const id='matchroom-'+slug,headliner=readMatchroomPair(hero,id);
 if(!headliner)return null;
 const raw=undercard?.split(/<div\s+class=["']fight["'][^>]*>/i).slice(1)??[];
 if(undercard&&(!raw.length||raw.length>39))return null;
 const undercardBouts=raw.map(row=>readMatchroomPair(row,id));
 if(undercardBouts.includes(null))return null;
 const bouts=[headliner,...undercardBouts.filter(Boolean)];
 const card={id,title:headliner.fighters.map(f=>f.name).join(' vs. '),sourceDate:date,timeTbd:true,venue:listing.venue,promotionId:'matchroom',sourceUrl:listing.url,checkedAt:new Date(now).toISOString(),bouts};
 return normalizeBoxingCard(card,{now,curated:true})?card:null;
}

class PromoterHttpError extends Error{
 constructor(status,retryAfter){super('Promoter HTTP '+status);this.status=status;this.retryAfter=retryAfter;}
}
async function matchroomHtml(fetcher,url){
 const r=await fetcher(url,{signal:AbortSignal.timeout(6000),redirect:'error',headers:{Accept:'text/html'}});
 if(!r.ok)throw new PromoterHttpError(r.status,r.headers?.get('retry-after'));
 if(!/^text\/html(?:;|$)/i.test(r.headers?.get('content-type')||'')||Number(r.headers?.get('content-length'))>MAX_HTML||!r.body)throw Error('Invalid promoter response');
 const reader=r.body.getReader(), decoder=new TextDecoder();let size=0,html='';
 try{
   for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_HTML){await reader.cancel();throw Error('Promoter response too large');}html+=decoder.decode(value,{stream:true});}
   return html+decoder.decode();
 }finally{reader.releaseLock();}
}

export class BoxingCardIntake{
 constructor({fetcher=fetch,now=Date.now,dataDir}={}){this.fetcher=fetcher;this.now=now;this.file=dataDir?path.join(dataDir,'boxing-matchroom-cache.json'):null;this.cards=new Map();this.ready=null;this.pending=null;this.next=0;this.blocked=false;this.error=null;}
 async restore(){
   if(!this.file)return;
   try{
     if((await stat(this.file)).size>250_000)return;
     const state=JSON.parse(await readFile(this.file,'utf8')), now=this.now();
     if(state?.version!==1||!Array.isArray(state.cards)||state.cards.length>30)return;
     this.cards=new Map(state.cards.filter(c=>PAGE.test(c?.sourceUrl||'')&&c.id==='matchroom-'+PAGE.exec(c.sourceUrl)[1]&&c.promotionId==='matchroom'&&c.timeTbd===true&&now-Date.parse(c.checkedAt)<=MAX_CACHE&&normalizeBoxingCard(c,{now,curated:true})).map(c=>[c.sourceUrl,c]));
     this.next=Math.min(now+REFRESH,Number(state.next)||0);
     this.blocked=state.blocked===true;
     if(this.blocked)this.error='Matchroom source access denied; automatic requests paused.';
   }catch{}
 }
 async save(){
   if(!this.file)return;
   try{await writeFile(this.file+'.tmp',JSON.stringify({version:1,cards:[...this.cards.values()],next:this.next,blocked:this.blocked}),{mode:0o600});await rename(this.file+'.tmp',this.file);}catch{}
 }
 async refresh(){
   const now=this.now();this.next=now+RETRY;
   try{
     const rows=readMatchroomSchedule(await matchroomHtml(this.fetcher,MATCHROOM_SCHEDULE));
     if(!rows)throw Error('Unexpected Matchroom schedule layout');
     const listed=new Set(rows.map(row=>row.url));
     // An authoritative schedule removes delisted cards; a failed page never replaces good data.
     for(const url of this.cards.keys())if(!listed.has(url))this.cards.delete(url);
     let misses=0;
     for(const row of rows){
       try{
         const card=readMatchroomEvent(await matchroomHtml(this.fetcher,row.url),row,this.now());
         if(card===false){this.cards.delete(row.url);continue;}
         if(!card){misses++;continue;}
         this.cards.set(row.url,card);
       }catch(e){
         if([401,403,429].includes(e.status))throw e;
         if([404,410].includes(e.status))this.cards.delete(row.url);
         else misses++;
       }
     }
     if(!misses)this.next=this.now()+REFRESH;
     this.error=misses?'Some Matchroom cards could not be verified.':null;
   }catch(e){
     if([401,403].includes(e.status))this.blocked=true;
     if(e.status===429){
       const s=e.retryAfter||'',until=/^\d+$/.test(s)?now+Number(s)*1000:Date.parse(s);
       if(Number.isFinite(until))this.next=Math.max(this.next,until);
     }
     this.error=this.blocked?'Matchroom source access denied; automatic requests paused.':'Matchroom schedule refresh unavailable.';
   }finally{await this.save();}
 }
 async get({waitForRefresh=false}={}){
   await (this.ready??=this.restore());
   const now=this.now();
   if(!this.blocked&&now>=this.next&&!this.pending)this.pending=this.refresh().finally(()=>{this.pending=null;});
   if(waitForRefresh&&this.pending)await this.pending;
   const seenAt=this.now(),today=torontoDay.format(seenAt);
   const cards=[...this.cards.values()].filter(c=>c.sourceDate>=today&&seenAt-Date.parse(c.checkedAt)<=MAX_CACHE);
   const games=cards.flatMap(c=>(normalizeBoxingCard(c,{now:seenAt,curated:true})?.games??[]).map(g=>({...g,scoreboardStale:seenAt-Date.parse(c.checkedAt)>REFRESH*2})));
   return {games,fetchedAt:cards.map(c=>c.checkedAt).sort().at(-1)||null,error:this.error};
 }
}
