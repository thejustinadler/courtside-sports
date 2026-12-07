import {localUfcRankingPortrait} from './ufc-ranking-portraits.mjs';
export const UFC_RANKING_CATEGORIES=Object.freeze(['rankingsMedia','rankingsMeta']);
const SOURCE='https://www.ufc.com/rankings';
const DIVISIONS={FLW:'Flyweight',BW:'Bantamweight',FTW:'Featherweight',LW:'Lightweight',WW:'Welterweight',MW:'Middleweight',LHW:'Light Heavyweight',HW:'Heavyweight',WSW:"Women's Strawweight",WFLW:"Women's Flyweight",WBW:"Women's Bantamweight"};
const bad=()=>{throw new Error('Invalid UFC rankings snapshot');};
const freeze=o=>{if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
const clean=value=>{if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>120||/[<>\x00-\x1f]/.test(value))bad();return value;};
function athlete(row,role){
 if(!row||row.role!==role)bad();
 const name=clean(row.name),href=row.athleteHref;
 if(typeof href!=='string'||!/^\/athlete\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(href)||row.athleteUrl!==`https://www.ufc.com${href}`)bad();
 if(role==='contender'){if(row.image!==null||!Number.isInteger(row.rank)||row.rank<1||row.rank>15)bad();}
 else if(row.rank!==null)bad();
 let image=row.image;
 if(image!==null){
  if(typeof image!=='string')bad();let url;try{url=new URL(image);}catch{bad();}
  if(url.protocol!=='https:'||url.hostname!=='ufc.com'||url.port||url.username||url.password||url.hash||!/^\/images\/styles\/athlete_profile_listing_medium_1x\/s3\/\d{4}-\d{2}\/(?:\d+\/)?[A-Za-z0-9_-]+\.png$/.test(url.pathname)||!/^\?itok=[A-Za-z0-9_-]{8}$/.test(url.search))bad();
 }
 return {role,rank:row.rank,displayRank:role==='champion'?'C':String(row.rank),displayValue:role==='champion'?'C':String(row.rank),athleteId:`ufc:${href.slice('/athlete/'.length)}`,provider:'ufc',name,athleteHref:href,athleteUrl:row.athleteUrl,image,headshot:image};
}
// This reads a packaged factual capture. It never fetches or updates observation time.
export function loadBundledUfcRankingsSnapshot(){return null;} // Runtime only; no snapshot is redistributed.
export function normalizeUfcRankings(snapshot,{category='rankingsMedia',now=Date.now()}={}){
 const system=category==='rankingsMedia'?'Media':category==='rankingsMeta'?'Meta':null;
 const base={id:`leaders:UFC:${system?category:'invalid'}`,kind:'rankings',league:'UFC',category:system?category:null,title:system?`UFC ${system} rankings`:'UFC rankings',source:{name:'UFC official rankings',url:SOURCE},sourceURL:SOURCE,snapshot:true,groups:[],status:'unavailable',unavailable:true,observedAt:null,fetchedAt:null,expiresAt:null,sourcePublishedText:null,sourceNote:'Official UFC rankings unavailable'};
 try{
  if(!system||snapshot?.schemaVersion!==1||snapshot.source?.url!==SOURCE||snapshot.publicationYearInferred!==false||![true,false].includes(snapshot.automaticRefreshVerified))bad();
  const http=snapshot.automaticRefreshVerified===true;
  if(http&&snapshot.captureMethod!=='ordinary-http')bad();
  const observed=snapshot.observationStartedAt;
  if(typeof observed!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(observed))bad();
  const start=Date.parse(observed);if(!Number.isFinite(start)||new Date(start).toISOString()!==observed.replace('Z','.000Z'))bad();
  const current=typeof now==='number'?now:typeof now==='string'?Date.parse(now):NaN;if(!Number.isFinite(current))bad();
  if(!Array.isArray(snapshot.systems)||snapshot.systems.length!==2||new Set(snapshot.systems.map(s=>s?.system)).size!==2||snapshot.systems.some(s=>!['Meta','Media'].includes(s?.system)))bad();
  const entry=snapshot.systems.find(s=>s.system===system);
  if((http?entry.sourceBlockVerified!==true:entry.activePanelVerified!==true)||entry.publicationDate!==null||!/^LAST UPDATED: (?:MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY), (?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\. (?:0[1-9]|[12]\d|3[01])$/.test(entry.publicationText))bad();
  if(!Array.isArray(entry.divisions)||entry.divisions.length!==11||new Set(entry.divisions.map(d=>d?.division)).size!==11)bad();
  const groups=entry.divisions.map(division=>{
   if(!Object.hasOwn(DIVISIONS,division.division)||division.divisionName!==DIVISIONS[division.division]||division.gender!==(division.divisionName.startsWith("Women's")?'women':'men')||!Array.isArray(division.rows)||division.rows.length!==15)bad();
   const champion=athlete(division.champion,'champion'),rows=division.rows.map(r=>athlete(r,'contender'));
   if(new Set([champion,...rows].map(r=>r.athleteId)).size!==16)bad();
   rows.forEach((row,i)=>{if(i===0&&row.rank!==1||i>0&&row.rank!==rows[i-1].rank&&row.rank!==i+1)bad();});
   return {id:division.division,name:division.divisionName,division:division.division,divisionName:division.divisionName,title:division.divisionName,gender:division.gender,rows:[champion,...rows]};
  });
  Object.assign(base,{observedAt:observed,fetchedAt:observed,expiresAt:null,sourcePublishedText:entry.publicationText,sourceNote:'Saved official UFC rankings',acquisitionMethod:http?'ordinary-http':'browser-capture'});
  if(current<start){base.reason='future-observation';return freeze(base);}
  return freeze({...base,status:'ready',unavailable:false,groups});
 }catch{return freeze({...base,reason:'malformed-snapshot'});}
}

let bundledSnapshot;
export function loadBundledUfcRankings({category='rankingsMedia',now=Date.now()}={}){
 try{bundledSnapshot??=loadBundledUfcRankingsSnapshot();}catch{return freeze({...normalizeUfcRankings(null,{category,now}),note:'Official UFC rankings unavailable'});}
 const data=normalizeUfcRankings(bundledSnapshot,{category,now});
 return freeze({...data,note:data.sourceNote,groups:data.groups.map(group=>({...group,rows:group.rows.map(row=>({...row,localImage:localUfcRankingPortrait(row)}))}))});
}
