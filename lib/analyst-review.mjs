import {readFile, writeFile, rename, stat} from 'node:fs/promises';
import path from 'node:path';
import {analystSourceUrl, validateAnalystDocument, providerEventTimestamp, boxingAnalystOccurrence} from './analyst-picks.mjs';
import {analystSources,sourceAnalyst} from './analyst-sources.mjs';

// Local, append-audited review workflow. No source URL is ever fetched here.
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ENTRIES = 500;
const MAX_SOURCE_AGE = 20 * 60 * 1000;
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value) ? value : null;
const text = (value, max=160) => typeof value === 'string' && value.trim() && value.length<=max && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : null;
const stamp = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const parsed=Date.parse(value), day=Date.parse(value.slice(0,10));
  return Number.isFinite(parsed) && Number.isFinite(day) && new Date(day).toISOString().slice(0,10)===value.slice(0,10) ? new Date(parsed).toISOString() : null;
};
const fail = (message, code=400) => { const error = new Error(message); error.statusCode=code; throw error; };
const identity = pick => `${pick.league}|${pick.eventId}|${pick.analyst.id}`;
const nowIso = now => { if (!Number.isFinite(now)) fail('Invalid server clock.',503); return new Date(now).toISOString(); };

export function reviewDraft(raw) {
  if (!object(raw) || !['NFL','NHL','UFC','BOXING'].includes(raw.league) || raw.market!=='moneyline') return null;
  const pick={id:id(raw.id), league:raw.league, market:'moneyline', eventId:id(raw.eventId), startsAt:stamp(raw.startsAt), selectionId:id(raw.selectionId), sourceUrl:analystSourceUrl(raw.sourceUrl), publishedAt:raw.publishedAt===null?null:stamp(raw.publishedAt)};
  const participantIds=Array.isArray(raw.participantIds)?raw.participantIds.map(id):[];
  if(Object.entries(pick).some(([key,value])=>value===null&&key!=='publishedAt')||(raw.publishedAt!==null&&!pick.publishedAt)||participantIds.length!==2||participantIds.some(value=>!value)||new Set(participantIds).size!==2||!participantIds.includes(pick.selectionId))return null;
  if(!object(raw.analyst)||!id(raw.analyst.id)||!text(raw.analyst.name,80)||!text(raw.analyst.outlet,80))return null;
  if(pick.publishedAt&&Date.parse(pick.publishedAt)>=Date.parse(pick.startsAt))return null;
  const analyst=sourceAnalyst(raw.analyst,raw.league);
  if(!analyst||!id(analyst.id))return null;
  return {...pick,participantIds:participantIds.sort(),analyst};
}

function freshGame(game, feed, now) {
  // The curated boxing card is a reviewed catalogue entry, not an ESPN poll.
  // Require a fresh production feed and exact promoter identity and require the
  // curator to cite the official card when verifying an outright selection.
  const fetchedAt=stamp(game?.league==='BOXING'?(boxingAnalystOccurrence(game)?feed?.fetchedAt:null):(game?.scoreboardFetchedAt||feed?.fetchedAt));
  const age=fetchedAt?now-Date.parse(fetchedAt):Infinity;
  return game && !game.sample && !game.scoreboardStale && !game.selectedSnapshot && !feed?.stale && age>=0 && age<=MAX_SOURCE_AGE && ['espn','thesportsdb'].includes(feed?.provider);
}
function matches(pick,game) {
  const participants=game?.teams?.map(team=>id(team?.id)).sort()||[];
  return game?.id===pick.eventId && game?.league===pick.league && providerEventTimestamp(game.startsAt)===pick.startsAt && participants.length===2 && participants.every((value,index)=>value===pick.participantIds[index]);
}
function matchupSnapshot(pick,game,feed,now){
  if(!matches(pick,game)||!freshGame(game,feed,now)||!text(game.title)||!game.teams.every(team=>text(team.name)))return null;
  return {title:game.title,teams:game.teams.map(team=>({id:team.id,name:team.name})),observedAt:nowIso(now)};
}
function cutoff(game) {
  const start=providerEventTimestamp(game?.startsAt), card=['UFC','BOXING'].includes(game?.league)?providerEventTimestamp(game.cardStartsAt):null;
  return start ? new Date(Math.min(Date.parse(start), card?Date.parse(card):Infinity)).toISOString() : null;
}
function eligibleGame(game,feed,now) {
  const lockAt=cutoff(game);
  return freshGame(game,feed,now) && ['NFL','NHL','UFC','BOXING'].includes(game.league) && (game.league!=='BOXING'||boxingAnalystOccurrence(game)) && game.status==='scheduled' && !game.timeTbd && lockAt && now<Date.parse(lockAt) && game.teams?.length===2 && game.teams.every(team=>id(team.id)&&text(team.name));
}
function resultFor(game,feed,now) {
  if(!freshGame(game,feed,now))return null;
  const status=String(game.scheduleStatus||'').toUpperCase();
  if(/CANCELLED|CANCELED|NO_CONTEST/.test(status))return {outcome:'void',winnerId:null};
  if(game.status!=='final')return null;
  if(/DRAW/.test(status))return {outcome:'draw',winnerId:null};
  if(['NFL','NHL'].includes(game.league)) {
    if(!game.teams.every(team=>Number.isSafeInteger(team.score)&&team.score>=0))return null;
    if(game.teams[0].score===game.teams[1].score)return game.league==='NHL'?null:{outcome:'draw',winnerId:null};
    return {outcome:'decided',winnerId:game.teams[game.teams[0].score>game.teams[1].score?0:1].id};
  }
  if(game.league==='BOXING'){
    if(!boxingAnalystOccurrence(game)||game.completionConfirmed!==true)return null;
    if(game.result?.method==='NC')return {outcome:'void',winnerId:null};
    if(game.result?.method==='DRAW')return {outcome:'draw',winnerId:null};
    return game.teams.some(t=>t.id===game.result?.winnerId)?{outcome:'decided',winnerId:game.result.winnerId}:null;
  }
  const winners=game.teams.filter(team=>team.winner===true);
  return winners.length===1?{outcome:'decided',winnerId:winners[0].id}:null;
}

export function reviewSummary(entries) {
  const groups=new Map();
  for(const entry of entries) {
    if(entry.status!=='approved')continue;
    const p=entry.pick,key=`${p.league}|${p.analyst.id}`;
    if(!groups.has(key))groups.set(key,{analyst:{...p.analyst},league:p.league,wins:0,losses:0,draws:0,voids:0,awaiting:0,from:null,through:null});
    const row=groups.get(key),result=entry.result;
    if(!result){row.awaiting++;continue;}
    row[result.grade==='win'?'wins':result.grade==='loss'?'losses':result.grade==='draw'?'draws':'voids']++;
    const day=p.startsAt.slice(0,10);row.from=!row.from||day<row.from?day:row.from;row.through=!row.through||day>row.through?day:row.through;
  }
  return [...groups.values()].map(row=>({...row,decidedPicks:row.wins+row.losses,accuracy:row.wins+row.losses?Math.round(1000*row.wins/(row.wins+row.losses))/10:null,smallSample:row.wins+row.losses<100}));
}

export class AnalystReview {
  constructor({dataDir,now=()=>Date.now()}) {
    this.file=path.join(dataDir,'analyst-review.json');this.now=now;this.tail=Promise.resolve();this.loaded=false;
    this.data={version:1,revision:0,entries:[]};this.error=null;
  }
  async load() {
    if(this.loaded)return;
    this.loaded=true;
    try {
      if((await stat(this.file)).size>MAX_BYTES)throw new Error('Review file is too large.');
      const body=await readFile(this.file,'utf8');if(Buffer.byteLength(body)>MAX_BYTES)throw new Error('Review file is too large.');
      const data=JSON.parse(body);
      if(!object(data)||data.version!==1||!Number.isSafeInteger(data.revision)||data.revision<0||!Array.isArray(data.entries)||data.entries.length>MAX_ENTRIES)throw new Error('Invalid review file.');
      const seen=new Set();
      for(const entry of data.entries) {
        const p=reviewDraft(entry?.pick);
        if(!p||seen.has(p.id)||!stamp(entry.firstSeenAt)||!['pending','approved','rejected'].includes(entry.status)||!Array.isArray(entry.audit)||entry.audit.length>100)throw new Error('Invalid review entry.');
        seen.add(p.id);
        if(entry.status==='approved' && (!stamp(entry.approvedAt)||!stamp(entry.lockAt)||Date.parse(entry.approvedAt)<Date.parse(entry.firstSeenAt)||Date.parse(entry.pick.checkedAt)<Date.parse(entry.approvedAt)||Date.parse(entry.approvedAt)>=Date.parse(entry.lockAt)||Date.parse(entry.firstSeenAt)>=Date.parse(entry.lockAt)||!validateAnalystDocument({version:1,picks:[entry.pick]}).picks.length))throw new Error('Invalid approval evidence.');
        if(entry.matchup && (!object(entry.matchup)||!text(entry.matchup.title)||!stamp(entry.matchup.observedAt)||!Array.isArray(entry.matchup.teams)||entry.matchup.teams.length!==2||entry.matchup.teams.some(team=>!object(team)||!p.participantIds.includes(team.id)||!text(team.name))||new Set(entry.matchup.teams.map(team=>team.id)).size!==2))throw new Error('Invalid matchup receipt.');
        if(entry.result && (!['win','loss','draw','void'].includes(entry.result.grade)||!stamp(entry.result.observedAt)||!analystSourceUrl(entry.result.sourceUrl)))throw new Error('Invalid result evidence.');
      }
      this.data=data;
    } catch(error) {
      if(error.code!=='ENOENT')this.error='Saved analyst review data could not be read safely. It has not been overwritten. Restore a valid backup and restart the server before making changes.';
    }
  }
  transact(operation) {
    const task=this.tail.catch(()=>{}).then(async()=>{await this.load();if(this.error)fail(this.error,503);return operation();});
    this.tail=task;return task;
  }
  async save(next) {
    next.revision=this.data.revision+1;
    const serialized=JSON.stringify(next,null,2);if(Buffer.byteLength(serialized)>MAX_BYTES)fail('Review archive is full. Preserve it and start a new reviewed archive manually.',413);
    await writeFile(this.file+'.tmp',serialized,{mode:0o600});await rename(this.file+'.tmp',this.file);this.data=next;
  }
  async snapshot(feed=null) {
    await this.tail.catch(()=>{});await this.load();
    const now=this.now();
    return {sources:analystSources,revision:this.data.revision,entries:structuredClone(this.data.entries),summary:reviewSummary(this.data.entries),error:this.error,serverTime:nowIso(now),games:(feed?.games||[]).filter(game=>eligibleGame(game,feed,now)).map(game=>({id:game.id,league:game.league,title:game.title,startsAt:providerEventTimestamp(game.startsAt),lockAt:cutoff(game),teams:game.teams.map(team=>({id:team.id,name:team.name}))})),note:'This server does not scrape analyst sources. Dot-managed checks may supply verified factual picks; imports still require source verification. Only selections first received and approved here before the event count toward the local record. Results refresh while the display or review page is open; missing or ambiguous results remain ungraded.'};
  }
  async document() {
    await this.tail.catch(()=>{});await this.load();
    return {version:1,configured:Boolean(this.error||this.data.revision),picks:this.error?[]:this.data.entries.filter(entry=>entry.status==='approved').map(entry=>structuredClone(entry.pick))};
  }
  async change(payload,feed) {
    return this.transact(async()=>{
      if(!object(payload)||payload.revision!==this.data.revision)fail('Review changed in another tab. Reload before trying again.',409);
      const now=this.now(),at=nowIso(now),next=structuredClone(this.data);
      if(payload.action==='import') {
        const rows=payload.document?.picks;
        if(payload.document?.version!==1||!Array.isArray(rows)||!rows.length||rows.length>100)fail('Import version 1 JSON with 1–100 picks.');
        if(next.entries.length+rows.length>MAX_ENTRIES)fail('Review queue holds at most 500 entries.',413);
        const normalized=rows.map(reviewDraft);
        const bad=normalized.findIndex(p=>!p);if(bad>=0)fail(`Entry ${bad+1} is invalid. Nothing was imported. Use exact NFL/NHL/UFC/boxing outright identities, an original source URL and pre-event publication time, or null when unknown.`);
        const ids=new Set(next.entries.map(e=>e.pick.id)),identities=new Set(next.entries.filter(e=>e.status!=='rejected').map(e=>identity(e.pick)));
        for(const pick of normalized) {
          if(ids.has(pick.id)||identities.has(identity(pick)))fail(`Duplicate pick or analyst/event: ${pick.id}. Nothing was imported. Reject an incorrect pending entry before importing a replacement.`);
          if(pick.publishedAt&&Date.parse(pick.publishedAt)>now)fail(`Publication time for ${pick.id} is in the future.`);
          ids.add(pick.id);identities.add(identity(pick));
          const game=feed?.games?.find(game=>game.id===pick.eventId);
          next.entries.push({pick,matchup:matchupSnapshot(pick,game,feed,now),firstSeenAt:at,status:'pending',rightsStatus:'unreviewed',approvedAt:null,lockAt:null,result:null,audit:[{type:'imported',at}]});
        }
      } else {
        const entry=next.entries.find(e=>e.pick.id===payload.id);if(!entry)fail('Unknown review entry.',404);
        if(payload.action==='approve') {
          if(entry.status!=='pending')fail('Only pending entries can be approved. Existing approvals are immutable.',409);
          const game=feed?.games?.find(g=>g.id===entry.pick.eventId),lockAt=cutoff(game);
          if(!matches(entry.pick,game)||!eligibleGame(game,feed,now)||Date.parse(entry.firstSeenAt)>now||Date.parse(entry.firstSeenAt)>=Date.parse(lockAt)||(entry.pick.publishedAt&&Date.parse(entry.pick.publishedAt)>=Date.parse(lockAt)))fail('Cannot approve: the exact fresh upcoming matchup must match, and receipt, verification and any known publication must precede its lock time. Late or changed picks receive no historical credit.');
          const r=payload.rights,factual=r?.basis==='factual-summary';
          if(factual){
            if(payload.confirmed!==true||analystSourceUrl(r.evidenceUrl)!==entry.pick.sourceUrl||!['manual','dot'].includes(r.verificationMethod))fail('Confirm the exact attributed winner in the linked original source, using manual or dot verification. Factual summaries do not grant reuse permission or bypass source restrictions.');
            const evidenceNote=r.evidenceNote===undefined?undefined:text(r.evidenceNote,300);
            const supportingUrls=r.supportingUrls===undefined?undefined:Array.isArray(r.supportingUrls)&&r.supportingUrls.length<=3?r.supportingUrls.map(analystSourceUrl):null;
            if(evidenceNote===null||supportingUrls===null||supportingUrls?.some(url=>!url)||supportingUrls&&new Set(supportingUrls).size!==supportingUrls.length)fail('Use a short factual evidence note (up to 300 characters) and at most three distinct HTTPS supporting URLs. Do not copy source commentary.');
            if(game.league==='BOXING'&&!supportingUrls?.includes(game.sourceUrl))fail('Verify the exact boxing pairing against its official promoter card and include that URL.');
            entry.pick.verification={basis:'factual-summary',sourceUrl:entry.pick.sourceUrl,verifiedAt:at,method:r.verificationMethod,...(evidenceNote===undefined?{}:{evidenceNote}),...(supportingUrls===undefined?{}:{supportingUrls})};
          }else{
            if(payload.confirmed!==true||!object(r)||!['published-license','explicit-permission'].includes(r.basis)||!analystSourceUrl(r.evidenceUrl))fail('Confirm that you checked the original pick and permission for this private display, with a valid evidence URL.');
            entry.pick.rights={basis:r.basis,scope:'private-display',evidenceUrl:analystSourceUrl(r.evidenceUrl),reviewedAt:at};
          }
          entry.pick.checkedAt=at;
          if(!validateAnalystDocument({version:1,picks:[entry.pick]}).picks.length)fail('Approval does not satisfy pick validation.');
          if(!entry.matchup)entry.matchup=matchupSnapshot(entry.pick,game,feed,now);
          entry.status='approved';entry.rightsStatus=factual?'not-claimed-factual-summary':'curator-confirmed';entry.approvedAt=at;entry.lockAt=lockAt;
          entry.audit.push({type:'approved',at,lockAt,...(factual?{verification:{...entry.pick.verification}}:{rights:{...entry.pick.rights}})});
        } else if(payload.action==='recheck') {
          if(entry.status!=='approved'||payload.confirmed!==true)fail('Confirm that the unchanged attributed pick and its existing evidence were checked again.');
          const game=feed?.games?.find(g=>g.id===entry.pick.eventId);
          if(!matches(entry.pick,game)||!eligibleGame(game,feed,now)||now<Date.parse(entry.approvedAt)||now<Date.parse(entry.pick.checkedAt)||now>=Date.parse(entry.lockAt))fail('Only an unchanged fresh upcoming pick may be rechecked before its original lock time.');
          if(entry.audit.length>=100)fail('Audit limit reached. Existing evidence is retained.');
          entry.pick.checkedAt=at;if(entry.pick.verification)entry.pick.verification.verifiedAt=at;entry.audit.push({type:'rechecked',at});
        } else if(payload.action==='reject') {
          if(entry.status!=='pending')fail('Only pending entries can be rejected. Approved history is retained.',409);
          const reason=text(payload.reason,300);if(!reason)fail('Provide a short rejection reason.');
          entry.status='rejected';entry.audit.push({type:'rejected',at,reason});
        } else fail('Unknown review action.');
      }
      await this.save(next);return {revision:this.data.revision};
    });
  }
  async settle(feed) {
    return this.transact(async()=>{
      const now=this.now(),at=nowIso(now),next=structuredClone(this.data);let changed=false;
      for(const entry of next.entries) {
        if(entry.status!=='approved')continue;
        const game=feed?.games?.find(g=>g.id===entry.pick.eventId);
        if(!matches(entry.pick,game)||now<Date.parse(entry.lockAt))continue;
        const result=resultFor(game,feed,now),sourceUrl=analystSourceUrl(game?.sourceUrl);
        if(!result||!sourceUrl)continue;
        if(!entry.matchup){const observed=matchupSnapshot(entry.pick,game,feed,now);if(observed){entry.matchup=observed;changed=true;}}
        const grade=result.outcome==='decided'?(result.winnerId===entry.pick.selectionId?'win':'loss'):result.outcome;
        if(entry.result?.grade===grade&&entry.result.winnerId===result.winnerId)continue;
        if(entry.audit.length>=100)continue; // Keep all prior evidence, never truncate to force an update.
        const previous=entry.result;
        entry.result={grade,winnerId:result.winnerId,observedAt:at,sourceUrl,provider:String(game.provider||feed.provider),sourceFetchedAt:game.scoreboardFetchedAt||feed.fetchedAt,score:['NFL','NHL'].includes(game.league)?game.teams.map(t=>({id:t.id,score:t.score})):null};
        entry.audit.push({type:previous?'result-corrected':'graded',at,result:{...entry.result},...(previous?{previous}:{} )});changed=true;
      }
      if(changed)await this.save(next);
    });
  }
}
