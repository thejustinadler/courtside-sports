import {constants} from 'node:fs';
import {open,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {loadBundledUfcRankingsSnapshot,normalizeUfcRankings,UFC_RANKING_CATEGORIES} from './ufc-rankings.mjs';
import {localUfcRankingPortrait} from './ufc-ranking-portraits.mjs';
import {parseUfcRankingsHtml} from './ufc-rankings-source.mjs';

export const UFC_RANKINGS_URL='https://www.ufc.com/rankings';
export const UFC_RANKINGS_REFRESH_MS=7*24*60*60*1000;
export const UFC_RANKINGS_MAX_BYTES=2*1024*1024;
const failedNote='Refresh unavailable · saved rankings retained';
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const validate=(snapshot,now)=>UFC_RANKING_CATEGORIES.every(category=>normalizeUfcRankings(snapshot,{category,now}).status==='ready');

// One server-owned instance per data directory. No dormant timers: selected-card
// polling drives checks. An attempt is durably recorded BEFORE any HTTP request.
export class UfcRankingsRefreshService{
 constructor({dataDir=null,fetcher=null,now=()=>Date.now(),timeoutMs=12000,parser=parseUfcRankingsHtml,snapshotLoader=loadBundledUfcRankingsSnapshot}={}){
  this.file=dataDir?path.join(dataDir,'ufc-rankings.json'):null;
  this.fetcher=fetcher;this.now=now;this.timeoutMs=Number.isFinite(timeoutMs)?Math.min(12000,Math.max(1,timeoutMs)):12000;this.parser=parser;this.snapshotLoader=snapshotLoader;
  this.state=null;this.loading=null;this.pending=null;this.blocked=false;this.lastSeen=null;
 }
 async initialize(now){
  let snapshot=null;try{snapshot=this.snapshotLoader();}catch{}
  const observed=Date.parse(snapshot?.observationStartedAt);
  this.state={schemaVersion:1,snapshot,lastAttemptAt:null,lastSuccessAt:observed,nextCheckAt:observed+UFC_RANKINGS_REFRESH_MS,refreshStatus:'scheduled',error:null};
  if(!validTime(now)||!validate(snapshot,now)){this.blocked=true;this.state.refreshStatus='failed';return;}
  if(!this.file)return;
  let handle;
  try{
   handle=await open(this.file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   const stat=await handle.stat();if(!stat.isFile()||stat.size<2||stat.size>UFC_RANKINGS_MAX_BYTES)throw Error('invalid-state');
   const buffer=Buffer.alloc(UFC_RANKINGS_MAX_BYTES+1);let size=0;
   while(size<buffer.length){const read=await handle.read(buffer,size,buffer.length-size,null);if(!read.bytesRead)break;size+=read.bytesRead;}
   if(size>UFC_RANKINGS_MAX_BYTES)throw Error('invalid-state');
   const saved=JSON.parse(buffer.subarray(0,size).toString('utf8'));
   const attempt=saved.lastAttemptAt;
   if(saved.schemaVersion!==1||!validate(saved.snapshot,now)||!validTime(saved.lastSuccessAt)||saved.lastSuccessAt>now||saved.lastSuccessAt!==Date.parse(saved.snapshot.observationStartedAt)||!validTime(saved.nextCheckAt)||!['scheduled','checking','ok','failed'].includes(saved.refreshStatus)||!(saved.error===null||typeof saved.error==='string'&&saved.error.length<=80))throw Error('invalid-state');
   if(attempt!==null&&(!validTime(attempt)||attempt>now||attempt<saved.lastSuccessAt))throw Error('invalid-state');
   if(saved.nextCheckAt!==(attempt??saved.lastSuccessAt)+UFC_RANKINGS_REFRESH_MS)throw Error('invalid-state');
   if(attempt===null&&saved.refreshStatus!=='scheduled'||attempt!==null&&saved.refreshStatus==='scheduled')throw Error('invalid-state');
   this.state=saved;
   if(saved.refreshStatus==='checking'){this.state.refreshStatus='failed';this.state.error='interrupted';}
  }catch(error){if(error.code!=='ENOENT'){this.blocked=true;this.state.refreshStatus='failed';this.state.error='invalid-state';}}
  finally{await handle?.close().catch(()=>{});}
 }
 async persist(state=this.state){
  if(!this.file)return;
  const body=JSON.stringify(state);if(Buffer.byteLength(body)>UFC_RANKINGS_MAX_BYTES)throw Error('state-too-large');
  const temp=this.file+'.'+randomUUID()+'.tmp';let handle;
  try{
   handle=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   await handle.writeFile(body);await handle.sync();await handle.close();handle=null;await rename(temp,this.file);
  }finally{await handle?.close().catch(()=>{});await unlink(temp).catch(()=>{});}
 }
 async refresh(attempt){
  this.state={...this.state,lastAttemptAt:attempt,nextCheckAt:attempt+UFC_RANKINGS_REFRESH_MS,refreshStatus:'checking',error:null};
  // A persistence failure must not turn into an unrecorded request after restart.
  try{await this.persist();}catch{this.blocked=true;this.state.refreshStatus='failed';this.state.error='persistence-unavailable';return;}
  const controller=new AbortController();let timer;
  try{
   const operation=(async()=>{
    const response=await this.fetcher(UFC_RANKINGS_URL,{signal:controller.signal,redirect:'error'});
    if(response.status!==200||response.redirected||response.url&&response.url!==UFC_RANKINGS_URL)throw Error('http-unavailable');
    if(!/^text\/html(?:\s*;|$)/i.test(response.headers?.get('content-type')||''))throw Error('invalid-content-type');
    const length=response.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>UFC_RANKINGS_MAX_BYTES))throw Error('response-too-large');
    if(!response.body?.getReader)throw Error('stream-unavailable');
    const reader=response.body.getReader();const chunks=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>UFC_RANKINGS_MAX_BYTES)throw Error('response-too-large');chunks.push(Buffer.from(value));}}
    catch(error){void reader.cancel().catch(()=>{});throw error;}
    finally{reader.releaseLock();}
    return Buffer.concat(chunks).toString('utf8');
   })();
   const html=await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},this.timeoutMs);})]);
   const completed=this.now();if(!validTime(completed)||completed<attempt)throw Error('clock-rollback');
   // Observation refers to the start of this actual successful source request.
   const observedAt=new Date(Math.floor(attempt/1000)*1000).toISOString().replace('.000Z','Z');
   const snapshot=this.parser(html,{observedAt,sourceUrl:UFC_RANKINGS_URL});
   if(!validate(snapshot,completed)||snapshot.observationStartedAt!==observedAt)throw Error('invalid-rankings');
   const next={...this.state,snapshot,lastSuccessAt:Date.parse(observedAt),refreshStatus:'ok',error:null};
   try{await this.persist(next);}catch{throw Error('persistence-unavailable');}
   this.state=next;
  }catch(error){
   controller.abort();this.state.refreshStatus='failed';this.state.error=['timeout','invalid-rankings','clock-rollback','persistence-unavailable','response-too-large','invalid-content-type','stream-unavailable','http-unavailable'].includes(error.message)?error.message:'refresh-unavailable';
   if(error.message==='clock-rollback'||error.message==='persistence-unavailable')this.blocked=true;
   try{await this.persist();}catch{this.blocked=true;}
  }finally{clearTimeout(timer);}
 }
 async get(categories=UFC_RANKING_CATEGORIES,{waitForRefresh=false}={}){
  const selected=[...new Set(categories)].filter(category=>UFC_RANKING_CATEGORIES.includes(category));if(!selected.length)return [];
  const now=this.now();this.loading??=this.initialize(now);await this.loading;
  if(!validTime(now)||this.lastSeen!==null&&now<this.lastSeen){this.blocked=true;this.state.refreshStatus='failed';this.state.error='clock-rollback';
   if(!validate(this.state.snapshot,now)){let fallback=null;try{fallback=this.snapshotLoader();}catch{}if(validate(fallback,now)){this.state.snapshot=fallback;this.state.lastSuccessAt=Date.parse(fallback.observationStartedAt);}}
  }
  this.lastSeen=now;
  if(this.fetcher&&!this.blocked&&!this.pending&&now>=this.state.nextCheckAt){
   this.pending=this.refresh(now).finally(()=>{this.pending=null;});
  }
  if(waitForRefresh&&this.pending)await this.pending;
  const refreshStatus=this.blocked?'failed':!this.fetcher?'unsupported':this.state.refreshStatus;
  const note=refreshStatus==='failed'?failedNote:refreshStatus==='checking'?'Checking rankings · saved rankings retained':refreshStatus==='unsupported'?'Saved official rankings · automatic refresh unavailable':refreshStatus==='ok'?'Official UFC rankings':'Saved official rankings';
  return selected.map(category=>{
   const data=normalizeUfcRankings(this.state.snapshot,{category,now:this.now()});
   return {...data,refreshStatus,note,sourceNote:note,groups:data.groups.map(group=>({...group,rows:group.rows.map(row=>({...row,localImage:localUfcRankingPortrait(row)}))}))};
  });
 }
}
