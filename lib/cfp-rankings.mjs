import path from 'node:path';
import {safeTeamLogo} from './images.mjs';
import {LeagueSnapshotStore} from './league-snapshot-store.mjs';

export const CFP_URL='https://site.api.espn.com/apis/site/v2/sports/football/college-football/rankings';
export const CFP_DATASET_ID='rankings:NCAAF:cfp';
export const CFP_REFRESH_MS=15*60*1000;
const DAY=86400000,MAX_RELEASE_AGE=14*DAY;
const text=(value,max=100)=>typeof value==='string'?value.trim().slice(0,max):'';
// ESPN's football season starts February 1; January belongs to the prior year.
export const cfpSeasonYear=now=>new Date(now).getUTCFullYear()-(new Date(now).getUTCMonth()===0?1:0);
const isCfp=item=>item?.kind==='rankings'&&item.league==='NCAAF'&&item.poll==='cfp';
const unavailable=note=>({id:CFP_DATASET_ID,kind:'rankings',league:'NCAAF',poll:'cfp',title:'CFP Top 25',status:'unavailable',rows:[],source:{name:'ESPN · CFP Selection Committee',url:CFP_URL},note});

// CFP is a dated committee release, not a live aggregate or the AP poll. Keep
// the release's complete record/ranking together and never merge game records.
export function normalizeCfpRankings(raw,{now=Date.now(),fetchedAt=new Date(now).toISOString()}={}){
 const checked=Date.parse(fetchedAt);
 if(!Number.isFinite(now)||!Number.isFinite(checked)||checked>now||now-checked>CFP_REFRESH_MS)throw Error('Unverified CFP check time.');
 if(!Array.isArray(raw?.leagues)||!raw.leagues.some(l=>l?.abbreviation==='NCAAF'&&String(l.id)==='23')||!Array.isArray(raw.rankings))throw Error('Unverified college football rankings feed.');
 const polls=raw.rankings.filter(p=>p?.type==='cfp'&&String(p.id)==='21');
 if(polls.length!==1)throw Error('CFP rankings have not been released.');
 const poll=polls[0],year=poll.season?.year,published=Date.parse(poll.date),week=poll.occurrence?.number;
 if(year!==cfpSeasonYear(now)||!Number.isInteger(year)||!Number.isFinite(published)||published>now||new Date(published).getUTCFullYear()!==year||new Date(published).getUTCMonth()<9||!Number.isInteger(week)||week<1||week>20)throw Error('CFP release season or date is unavailable.');
 const seasonEnd=Date.UTC(year+1,1,1),final=poll.occurrence?.last===true&&new Date(published).getUTCMonth()===11;
 const expires=Math.min(seasonEnd,final?seasonEnd:published+MAX_RELEASE_AGE);
 if(now>=expires||!Array.isArray(poll.ranks)||poll.ranks.length!==25)throw Error('No current complete CFP Top 25 is available.');
 const seen=new Set();
 const rows=poll.ranks.map((entry,index)=>{
  const rank=entry?.current,team=entry?.team,id=String(team?.id||''),name=text(team?.location||team?.nickname||team?.displayName),code=text(team?.abbreviation,12);
  const record=/^(\d{1,2})-(\d{1,2})$/.exec(text(entry?.recordSummary,8));
  if(rank!==index+1||!/^\d{1,12}$/.test(id)||seen.has(id)||!name||!code||!record||Number(record[1])+Number(record[2])>20||entry.date&&entry.date!==poll.date)throw Error('Incomplete or inconsistent CFP team rankings.');
  seen.add(id);
  const previous=Number.isInteger(entry.previous)&&entry.previous>=0&&entry.previous<=25?entry.previous:null;
  const supplied=team.logos?.find(l=>l.rel?.includes('default'))?.href||team.logo;
  const safe=safeTeamLogo(supplied),logo=safe&&new URL(safe).pathname.startsWith('/i/teamlogos/ncaa/')?safe:null;
  return {rank,previous,team:{id,name,code,provider:'espn',logo},values:{wins:Number(record[1]),losses:Number(record[2])},record:record[0]};
 });
 return {id:CFP_DATASET_ID,kind:'rankings',league:'NCAAF',poll:'cfp',title:'CFP Top 25',status:'ready',rows,season:{year,label:String(year),type:2,phase:'Regular Season'},week,publishedAt:new Date(published).toISOString(),fetchedAt,expiresAt:new Date(expires).toISOString(),final,source:{name:'ESPN · CFP Selection Committee',url:CFP_URL},note:'Verified CFP selection committee release.'};
}
function compactRaw(raw){
 const p=raw.rankings.find(p=>p.type==='cfp'&&String(p.id)==='21');
 return {leagues:[{id:'23',abbreviation:'NCAAF'}],rankings:[{id:'21',type:'cfp',season:{year:p.season.year},date:p.date,occurrence:{number:p.occurrence.number,last:p.occurrence.last===true},ranks:p.ranks.map(r=>({current:r.current,previous:r.previous,date:r.date,recordSummary:r.recordSummary,team:{id:r.team.id,location:r.team.location,nickname:r.team.nickname,displayName:r.team.displayName,abbreviation:r.team.abbreviation,logo:r.team.logos?.find(l=>l.rel?.includes('default'))?.href||r.team.logo}}))}]};
}
function restore(entry,now){
 if(entry?.provider!=='espn'||entry.policy!=='cfp-release-v1'||entry.url!==CFP_URL||entry.safeAt!==entry.fetchedAt||!Number.isFinite(Date.parse(entry.fetchedAt))||Date.parse(entry.fetchedAt)>now)throw Error('Invalid CFP snapshot provenance.');
 // Revalidate the saved release at its check time, then its expiry/season now.
 const data=normalizeCfpRankings(entry.raw,{now:Date.parse(entry.fetchedAt),fetchedAt:entry.fetchedAt});
 if(data.season.year!==cfpSeasonYear(now)||now>=Date.parse(data.expiresAt))throw Error('Expired CFP snapshot.');
 return data;
}
export class CfpRankings{
 constructor({resource=null,now=()=>Date.now(),dataDir=null,budgetMs=4000}={}){
  this.resource=resource;this.now=now;this.budgetMs=budgetMs;this.saved=null;this.entry=null;this.pending=null;this.loaded=false;this.loading=null;this.lastAttempt=null;this.note='CFP rankings unavailable.';this.held=false;
  this.store=new LeagueSnapshotStore(dataDir);if(dataDir)this.store.file=path.join(dataDir,'cfp-rankings.json');
 }
 async load(){
  if(!this.loading)this.loading=this.store.load(this.now(),restore).then(rows=>{if(rows.length===1){this.entry=rows[0].entry;this.saved=rows[0].data;this.held=true;}}).finally(()=>{this.loaded=true;});
  await this.loading;
 }
 async refresh(){
  this.lastAttempt=this.now();
  try{
   const result=await this.resource(CFP_URL,CFP_REFRESH_MS,{deadline:Date.now()+this.budgetMs});
   const now=this.now(),checked=Date.parse(result?.fetchedAt||'');
   if(result?.error||result?.stale||!Number.isFinite(checked)||checked>now||now-checked>CFP_REFRESH_MS)throw Error('CFP feed unavailable.');
   const raw=result.data;
   // A fresh, correctly identified feed with no CFP poll is authoritative
   // absence, not an excuse to use AP or resurrect an old release.
   if(Array.isArray(raw?.leagues)&&raw.leagues.some(l=>l?.abbreviation==='NCAAF'&&String(l.id)==='23')&&Array.isArray(raw.rankings)&&!raw.rankings.some(p=>p?.type==='cfp')){
    this.saved=null;this.entry=null;this.note='CFP rankings have not been released.';await this.store.save([],now);return;
   }
   const data=normalizeCfpRankings(raw,{now,fetchedAt:result.fetchedAt});
   if(this.saved&&Date.parse(data.publishedAt)<Date.parse(this.saved.publishedAt))throw Error('Older CFP release ignored.');
   this.saved=data;this.entry={provider:'espn',policy:'cfp-release-v1',url:CFP_URL,fetchedAt:data.fetchedAt,safeAt:data.fetchedAt,raw:compactRaw(raw)};this.held=false;this.note=data.note;
   await this.store.save([this.entry],now);
  }catch{this.held=true;this.note='CFP refresh unavailable; last verified current release retained.';}
 }
 async get(config,feedState,{waitForRefresh=true}={}){
  if((config?.statsCards?.enabled??config?.tvPlaylist?.enabled)!==true||!(config.tvPlaylist?.items||[]).some(i=>i.enabled!==false&&isCfp(i)))return [];
  if(!this.resource||feedState?.provider!=='espn'||feedState.sourceDatePinned)return [unavailable('CFP rankings require a current ESPN feed.')];
  if(!this.loaded)await this.load();
  const now=this.now();
  if(this.lastAttempt!==null&&now<this.lastAttempt){this.saved=null;this.entry=null;this.lastAttempt=null;}
  if(this.saved&&(this.saved.season.year!==cfpSeasonYear(now)||now>=Date.parse(this.saved.expiresAt))){this.saved=null;this.entry=null;}
  if(!this.pending&&(this.lastAttempt===null||now-this.lastAttempt>=CFP_REFRESH_MS))this.pending=this.refresh().finally(()=>{this.pending=null;});
  if(waitForRefresh&&this.pending)await this.pending;
  if(!this.saved||this.saved.season.year!==cfpSeasonYear(this.now())||this.now()>=Date.parse(this.saved.expiresAt))return [unavailable(this.note)];
  return [{...structuredClone(this.saved),status:this.held?'held':'ready',note:this.note}];
 }
}
