// ESPN's league-qualified athlete records resolve to the overall MMA record.
// Do not present this as UFC-only. See docs/espn-research/career-wins-notes.md.
const list=value=>Array.isArray(value)?value:[];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
export const MAX_HISTORY_BYTES=2*1024*1024;
export function fighterRecordUrl(id){
  return /^\d+$/.test(String(id))?`https://sports.core.api.espn.com/v2/sports/mma/athletes/${id}/records`:null;
}
export function fighterHistoryUrl(profile,id){
  if(!/^\d+$/.test(String(id))||String(profile?.id)!==String(id))return null;
  for(const link of list(profile.links)){
    if(!list(link?.rel).includes('history'))continue;
    try{const url=new URL(link.href);if(url.protocol==='https:'&&url.hostname==='www.espn.com'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&new RegExp(`^/mma/fighter/history/_/id/${id}/[a-z0-9-]+/?$`).test(url.pathname))return url.href;}catch{}
  }
  return null;
}
// Parse JSON data, never execute provider scripts. Fixed path and byte budget
// deliberately fail closed if the public history page changes its structure.
export function parseFighterHistory(html){
  if(typeof html!=='string'||Buffer.byteLength(html)>MAX_HISTORY_BYTES)throw new Error('Fighter history exceeds the supported size.');
  const match=/window\[['"]__espnfitt__['"]\]\s*=\s*/.exec(html);
  if(!match)throw new Error('Fighter history payload unavailable.');
  const start=match.index+match[0].length;
  if(html[start]!=='{')throw new Error('Fighter history payload is not JSON.');
  let depth=0,inString=false,escaped=false,end=-1;
  for(let i=start;i<html.length;i++){
    const char=html[i];
    if(inString){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')inString=false;continue;}
    if(char==='"')inString=true;
    else if(char==='{')depth++;
    else if(char==='}'&&--depth===0){end=i+1;break;}
  }
  if(end<0)throw new Error('Fighter history JSON is incomplete.');
  const payload=JSON.parse(html.slice(start,end))?.page?.content?.player?.prtlCmnApiRsp;
  if(!payload||!Array.isArray(payload.events)||!payload.eventsMap||typeof payload.eventsMap!=='object'||Array.isArray(payload.eventsMap))throw new Error('Fighter history structure unavailable.');
  // Store only the fields needed to identify and count career results.
  return {athlete:{id:payload.athlete?.id,uid:payload.athlete?.uid},events:payload.events,
    eventsMap:Object.fromEntries(Object.entries(payload.eventsMap).map(([key,event])=>[key,{gameResult:event?.gameResult,method:event?.status?.result?.name}]))};
}
export async function readFighterHistory(response){
  const length=Number(response.headers?.get('content-length'));
  if(Number.isFinite(length)&&length>MAX_HISTORY_BYTES)throw new Error('Fighter history exceeds the supported size.');
  if(!response.body?.getReader)return parseFighterHistory(await response.text());
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_HISTORY_BYTES){await reader.cancel();throw new Error('Fighter history exceeds the supported size.');}chunks.push(value);}}finally{reader.releaseLock();}
  return parseFighterHistory(Buffer.concat(chunks).toString('utf8'));
}
function matchesRecord(ref,id){
  try{const url=new URL(ref);return ['http:','https:'].includes(url.protocol)&&url.hostname==='sports.core.api.espn.com'&&!url.username&&!url.password&&!url.port&&!url.hash&&url.pathname===`/v2/sports/mma/athletes/${id}/records/0`;}catch{return false;}
}
function careerRecord(competitorId,resource){
  const records=list(resource?.data?.items).filter(record=>record?.type==='total'&&record.name==='overall'&&matchesRecord(record.$ref,competitorId));
  if(records.length!==1)return null;
  const record=records[0];
  const stat=name=>{const values=list(record.stats).filter(stat=>stat?.name===name);return values.length===1?count(values[0].value):null;};
  const result={wins:stat('wins'),losses:stat('losses'),draws:stat('draws'),noContests:stat('noContests'),ko:stat('tkos'),submission:stat('submissions')};
  if(result.wins===null||[result.ko,result.submission].some(value=>value!==null&&value>result.wins)||(result.ko??0)+(result.submission??0)>result.wins)return null;
  return result;
}
// Exact observed method names plus their standard decision variants. Unknown
// methods suppress the decision count, never become decision victories.
function winMethod(method){
  if(['tko-punches','tko-elbows','tko-knees','tko-knee','tko-knees-and-punches','tko-corner-stoppage','tko-retirement','tko-injury','tko-ground-and-pound','tko-strikes','tko-leg-kick','tko-doctor-stoppage','ko-head-kick','ko-punch','ko-knee'].includes(method))return 'ko';
  if(method==='technical-submission-rear-naked-choke')return 'submission';
  if(method==='decision')return 'decision';
  if(method==='kotko'||/^(?:ko|tko)(?:---[a-z-]+)?$/.test(method||''))return 'ko';
  if(method==='submission'||/^submission-[a-z-]+$/.test(method||''))return 'submission';
  if(/^(?:decision---(?:unanimous|split|majority|technical)|(?:unanimous|split|majority|technical)-decision)$/.test(method||''))return 'decision';
  if(['disqualification','dq','forfeit'].includes(method))return 'other';
  return null;
}
function reconciledHistory(history,id,record){
  if(String(history?.athlete?.id)!==String(id)||history.athlete.uid!==`s:3301~a:${id}`||!Array.isArray(history.events)||!history.eventsMap)return null;
  if(['wins','losses','draws','noContests'].some(name=>record[name]===null))return null;
  const events=history.events,keys=Object.keys(history.eventsMap);
  if(new Set(events).size!==events.length||keys.length!==events.length||events.some(key=>typeof key!=='string'||!/^s:3301~l:\d+~e:\d+~c:\d+$/.test(key)||!Object.hasOwn(history.eventsMap,key)))return null;
  const results={W:0,L:0,D:0,NC:0},methods={ko:0,submission:0,decision:0,other:0};
  for(const key of events){const event=history.eventsMap[key];if(!event||!Object.hasOwn(results,event.gameResult))return null;results[event.gameResult]++;if(event.gameResult==='W'){const method=winMethod(event.method);if(!method)return null;methods[method]++;}}
  if(results.W!==record.wins||results.L!==record.losses||results.D!==record.draws||results.NC!==record.noContests)return null;
  if(record.ko===null||record.submission===null||methods.ko!==record.ko||methods.submission!==record.submission)return null;
  return methods;
}
export function fighterWinTypes(competitorId,resource={},historyResource={}){
  const record=careerRecord(competitorId,resource);if(!record)return null;
  const history=reconciledHistory(historyResource.data,competitorId,record);
  const counts={ko:record.ko,submission:record.submission,decision:history?.decision??null};
  return {competitorId:String(competitorId),totalWins:record.wins,counts,otherWins:history?.other??null,
    checkedAt:[resource.fetchedAt,history?historyResource.fetchedAt:null].filter(Boolean).sort()[0]||null,
    stale:Boolean(resource.stale)||(Boolean(history)&&Boolean(historyResource.stale)),historyComplete:Boolean(history)};
}
export function careerWinComparison(game,resources=[],histories=[]){
  const fighters=game.teams.map((team,index)=>fighterWinTypes(team.id,resources[index],histories[index]));
  return {scope:'mma-career',source:'ESPN career records / fight history',fighters:fighters.filter(Boolean),
    checkedAt:fighters.map(fighter=>fighter?.checkedAt).filter(Boolean).sort()[0]||null,
    stale:Boolean(game.scoreboardStale)||fighters.some(fighter=>fighter?.stale),unavailable:fighters.some(fighter=>!fighter)};
}
