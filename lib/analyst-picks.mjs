import {LIVE_TEAM_LEAGUES,teamGameIdentity} from './team-prefight-odds.mjs';
import {visibleMarketFavorite} from './odds.mjs';
// Manually verified outright picks. This module never fetches a source,
// infers a selection, creates a prediction, or verifies a license by itself.
const SPORTS = new Set(['NFL', 'NHL', 'UFC', 'BOXING']);
const TEAM_SPORTS=new Set(['NFL','NHL']);
const DAY = 86400000;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value, max = 160) => typeof value === 'string' && value.trim() && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : null;
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value) ? value : null;
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && date(value.slice(0,10)) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 100000 ? value : null;

// ESPN may provide event/card starts to the minute (e.g. 2026-11-08T14:30Z).
// Normalize only provider schedule values. Imported/source-authored timestamps
// keep their stricter seconds-and-timezone requirement.
export function providerEventTimestamp(value) {
  if(typeof value!=='string')return null;
  return timestamp(value.replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(Z|[+-]\d{2}:\d{2})$/, '$1:00$2'));
}

export function analystSourceUrl(value) {
  if (!text(value, 2048)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || url.hostname.endsWith('.local')) return null;
    return url.href;
  } catch { return null; }
}

function sources(league) {
  // Directory links, not a claim that any particular game has published picks.
  if (league === 'NFL') return [{label:'Browse NFL picks at Fantasy Nerds',url:'https://fantasynerds.com/nfl/picks'}];
  if (league === 'BOXING') return [{label:'Browse Bad Left Hook predictions',url:'https://www.badlefthook.com/boxing-predictions'}];
  if (league === 'UFC') return [{label:'Browse MMA Junkie coverage',url:'https://mmajunkie.usatoday.com/'}];
  return [];
}

function normalizeRecord(raw, pick) {
  if (!object(raw) || raw.league !== pick.league || raw.market !== 'moneyline') return null;
  const wins = count(raw.wins), losses = count(raw.losses), from = date(raw.from), through = date(raw.through);
  const draws = raw.draws === undefined ? null : count(raw.draws), voids = raw.voids === undefined ? null : count(raw.voids);
  const scope = text(raw.scope), sourceUrl = analystSourceUrl(raw.sourceUrl);
  if (wins === null || losses === null || !from || !through || from > through || through > pick.checkedAt.slice(0,10) || !scope || !sourceUrl) return null;
  if ((raw.draws !== undefined && draws === null) || (raw.voids !== undefined && voids === null)) return null;
  return {league:raw.league,market:'moneyline',wins,losses,draws,voids,from,through,scope,sourceUrl,decidedPicks:wins+losses};
}

function normalizePick(raw, sports=SPORTS) {
  if (!object(raw) || !sports.has(raw.league) || raw.market !== 'moneyline') return null;
  const pick = {id:id(raw.id),league:raw.league,eventId:id(raw.eventId),startsAt:timestamp(raw.startsAt),market:'moneyline',selectionId:id(raw.selectionId),sourceUrl:analystSourceUrl(raw.sourceUrl),publishedAt:raw.publishedAt===null?null:timestamp(raw.publishedAt),checkedAt:timestamp(raw.checkedAt)};
  if (Object.entries(pick).some(([key,value]) => value === null && key !== 'publishedAt') || (raw.publishedAt!==null&&!pick.publishedAt)) return null;
  const participants = Array.isArray(raw.participantIds) ? raw.participantIds.map(id) : [];
  if (participants.length !== 2 || participants.some(value => !value) || new Set(participants).size !== 2 || !participants.includes(pick.selectionId)) return null;
  if (!object(raw.analyst) || !id(raw.analyst.id) || !text(raw.analyst.name,80) || !text(raw.analyst.outlet,80)) return null;
  const rights = raw.rights, verification=raw.verification;
  const factual=object(verification)&&verification.basis==='factual-summary';
  if(factual){
    // An attribution receipt, not a copyright licence or a claim that access
    // restrictions were waived. Store only the selected winner and evidence.
    if(rights!==undefined || !['manual','dot'].includes(verification.method) || analystSourceUrl(verification.sourceUrl)!==pick.sourceUrl || !timestamp(verification.verifiedAt) || Date.parse(verification.verifiedAt)>Date.parse(pick.checkedAt) || (pick.publishedAt&&Date.parse(verification.verifiedAt)<Date.parse(pick.publishedAt)))return null;
    const evidenceNote=verification.evidenceNote===undefined?undefined:text(verification.evidenceNote,300);
    const supportingUrls=verification.supportingUrls===undefined?undefined:Array.isArray(verification.supportingUrls)&&verification.supportingUrls.length<=3?verification.supportingUrls.map(analystSourceUrl):null;
    if(evidenceNote===null||supportingUrls===null||supportingUrls?.some(url=>!url)||supportingUrls&&new Set(supportingUrls).size!==supportingUrls.length)return null;
    pick.verification={basis:'factual-summary',sourceUrl:pick.sourceUrl,verifiedAt:timestamp(verification.verifiedAt),method:verification.method,...(evidenceNote===undefined?{}:{evidenceNote}),...(supportingUrls===undefined?{}:{supportingUrls})};
  }else{
    if (verification!==undefined || !object(rights) || !['published-license','explicit-permission'].includes(rights.basis) || rights.scope !== 'private-display' || !analystSourceUrl(rights.evidenceUrl) || !timestamp(rights.reviewedAt) || !pick.publishedAt) return null;
    if(Date.parse(rights.reviewedAt)>Date.parse(pick.checkedAt))return null;
    pick.rights={basis:rights.basis,scope:rights.scope,evidenceUrl:analystSourceUrl(rights.evidenceUrl),reviewedAt:timestamp(rights.reviewedAt)};
  }
  if (pick.publishedAt && (Date.parse(pick.publishedAt) >= Date.parse(pick.startsAt) || Date.parse(pick.checkedAt) < Date.parse(pick.publishedAt))) return null;
  Object.assign(pick, {participantIds:[...participants].sort(),analyst:{id:raw.analyst.id,name:raw.analyst.name.trim(),outlet:raw.analyst.outlet.trim()}});
  pick.record = raw.record === undefined ? null : normalizeRecord(raw.record,pick);
  if (raw.record !== undefined && !pick.record) return null;
  return pick;
}

/** Syntactic validation is not legal clearance. Linked factual attribution or reuse evidence must be reviewed.
 * Factual-summary receipts do not claim a licence or waive access restrictions.
 * Invalid or duplicate analyst/event entries are withheld, never repaired. */
export function validateAnalystDocument(document) {
  if (document === null || document === undefined) return {picks:[],issues:[],configured:false};
  if (!object(document) || document.version !== 1 || !Array.isArray(document.picks) || document.picks.length > 500) return {picks:[],issues:['Invalid analyst document. Expected version 1 and at most 500 picks.'],configured:true};
  const issues = [], normalized = [];
  document.picks.forEach((raw,index) => {
    const pick = normalizePick(raw);
    if (pick) normalized.push(pick);
    else issues.push(`Entry ${index + 1} withheld: invalid outright pick, attribution, record, timing, or reuse evidence.`);
  });
  const ids = new Map(), identities = new Map();
  for (const pick of normalized) {
    ids.set(pick.id,(ids.get(pick.id)||0)+1);
    const key = `${pick.league}|${pick.eventId}|${pick.analyst.id}`;
    identities.set(key,(identities.get(key)||0)+1);
  }
  const picks = normalized.filter(pick => ids.get(pick.id) === 1 && identities.get(`${pick.league}|${pick.eventId}|${pick.analyst.id}`) === 1);
  if (picks.length !== normalized.length) issues.push('Duplicate pick IDs or analyst/event entries withheld. Keep one explicitly selected version.');
  return {picks,issues,configured:true};
}

// Read-only display exception. Approval/verification/lock records are never
// edited, and no result or grading field participates in this decision.
function ufcOccurrence(game){
 const startsAt=providerEventTimestamp(game?.startsAt),cardStartsAt=providerEventTimestamp(game?.cardStartsAt),participantIds=(game?.teams||[]).map(t=>id(t?.id)).sort();
 if(game?.league!=='UFC'||game.sample||game.timeTbd||game.scoreboardStale||game.selectedSnapshot||!/^\d+$/.test(game.eventId||'')||!/^\d+$/.test(game.competitionId||'')||game.id!==`espn-UFC-${game.competitionId}`||!startsAt||!cardStartsAt||participantIds.length!==2||participantIds.some(x=>!x)||participantIds[0]===participantIds[1])return null;
 return {gameId:game.id,eventId:game.eventId,competitionId:game.competitionId,startsAt,cardStartsAt,participantIds};
}
function approvedUfcReceipt(pick,game,entries){
 const occurrence=ufcOccurrence(game);if(!occurrence||!Array.isArray(entries))return null;
 const rows=entries.filter(e=>e?.pick?.id===pick.id);if(rows.length!==1)return null;const e=rows[0];
 if(e.status!=='approved'||e.withdrawn===true||e.withdrawnAt!=null||e.pick.withdrawn===true||e.pick.withdrawnAt!=null||JSON.stringify(normalizePick(e.pick))!==JSON.stringify(pick))return null;
 if(e.rightsStatus!==(pick.verification?'not-claimed-factual-summary':'curator-confirmed'))return null;
 const approvedAt=timestamp(e.approvedAt),firstSeenAt=timestamp(e.firstSeenAt),lockAt=timestamp(e.lockAt),lock=Math.min(Date.parse(occurrence.startsAt),Date.parse(occurrence.cardStartsAt));
 if(!approvedAt||!firstSeenAt||!lockAt||Date.parse(lockAt)!==lock||Date.parse(firstSeenAt)>Date.parse(approvedAt)||Date.parse(approvedAt)>Date.parse(pick.checkedAt)||Date.parse(pick.checkedAt)>=lock||(pick.publishedAt&&Date.parse(pick.publishedAt)>=lock))return null;
 return {kind:'approved-ufc-occurrence',...occurrence,approvedAt,lockAt,checkedAt:pick.checkedAt};
}
function currentUfcReceipt(game,pick){
 const occurrence=ufcOccurrence(game),r=pick?.displayApproval;if(!occurrence||r?.kind!=='approved-ufc-occurrence')return false;
 if(Object.keys(occurrence).some(k=>JSON.stringify(occurrence[k])!==JSON.stringify(r[k]))||r.checkedAt!==pick.checkedAt)return false;
 const approved=Date.parse(timestamp(r.approvedAt)||''),lock=Date.parse(timestamp(r.lockAt)||''),checked=Date.parse(timestamp(pick.checkedAt)||'');
 return [approved,lock,checked].every(Number.isFinite)&&approved<=checked&&checked<lock&&lock===Math.min(Date.parse(occurrence.startsAt),Date.parse(occurrence.cardStartsAt));
}

export function boxingAnalystOccurrence(game) {
 return game?.league==='BOXING'&&game.boxingCurated===true&&game.boxingPromotionId==='pbc'&&/^pbc-\d+$/.test(game.eventId||'')&&
   id(game.competitionId)&&game.id==='boxing-'+game.eventId+'-'+game.competitionId&&
   game.sourceUrl==='https://www.premierboxingchampions.com/events/'+game.eventId.slice(4)&&
   !game.displayFrozen&&!game.displayBuffering&&!game.selectedSnapshot&&!game.scoreboardStale&&
   !/cancel|postpon|suspend|abandon|delay/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`);
}
function previewPickStale(game,start,now) {
 if(TEAM_SPORTS.has(game.league))return start<=now;
 if(game.league==='BOXING')return !boxingAnalystOccurrence(game)||Math.min(start,Date.parse(providerEventTimestamp(game.cardStartsAt)||game.startsAt))<=now;
 return start<now-DAY;
}

/** game.id is the dashboard's competition/bout ID, not the master UFC card ID.
 * A change to either opponent or start snapshot requires manual re-review. */
export function analystPicks(game, document = null, {now=Date.now(),maxAgeMs=3*DAY,trackedRecords=[],approvedEntries=null} = {}) {
  const panel = {title:'Analyst picks',status:'unavailable',mode:'manual',picks:[],sourceLinks:sources(game?.league),issues:[],withheldCount:0,consensus:null,note:'No verified picks available for this matchup. Coverage may be incomplete.'};
  if (!SPORTS.has(game?.league) || game?.status !== 'scheduled' || game?.sample) return {...panel,status:'not-applicable',sourceLinks:[],note:'Outright analyst picks are only shown for real upcoming NFL, NHL, UFC and verified boxing matchups.'};
  if (!Number.isFinite(now) || !Number.isFinite(maxAgeMs) || maxAgeMs <= 0 || maxAgeMs > 7*DAY) return {...panel,note:'Analyst picks unavailable: invalid freshness window.'};
  const startsAt = providerEventTimestamp(game.startsAt), teams = Array.isArray(game.teams) ? game.teams : [], participants = teams.map(team=>id(team?.id)).sort();
  if (!startsAt || game.timeTbd || participants.length !== 2 || participants.some(value=>!value) || participants[0] === participants[1]) return {...panel,note:'Analyst picks unavailable until the source confirms this matchup and its start or card time.'};
  if (game.scoreboardStale) return {...panel,status:'stale',note:'Matchup data is stale. Analyst selections are hidden until the matchup is confirmed.'};
  // A UFC clock is a card/segment time, not a bout appointment. Keep remaining
  // scheduled bouts eligible for at most one day, never infer that they are live.
  if (previewPickStale(game,Date.parse(startsAt),now)) return {...panel,status:'stale',note:'The scheduled start snapshot is past its safe display window. Analyst selections are hidden.'};
  const result = validateAnalystDocument(document);
  panel.issues = result.issues;
  const candidates = result.picks.filter(pick => pick.league === game.league && pick.eventId === game.id);
  const ready = [];
  for (const pick of candidates) {
    const age = now-Date.parse(pick.checkedAt),displayApproval=approvedUfcReceipt(pick,game,approvedEntries);
    if(game.league==='UFC'&&approvedEntries!==null&&!displayApproval){panel.withheldCount++;continue;}
    if (pick.startsAt !== startsAt || pick.participantIds.some((value,index)=>value !== participants[index]) || age < 0 || (age > maxAgeMs&&!displayApproval)) { panel.withheldCount++; continue; }
    const team = teams.find(team=>team.id === pick.selectionId);
    const selectionName = text(team?.name,160);
    if (!selectionName) { panel.withheldCount++; continue; }
    // Permission evidence is for the private input/review workflow, not the
    // user-facing feed API or renderer.
    ready.push({id:pick.id,analyst:{...pick.analyst},selectionId:pick.selectionId,selectionName,market:'moneyline',sourceUrl:pick.sourceUrl,publishedAt:pick.publishedAt,checkedAt:pick.checkedAt,...(displayApproval?{displayApproval}:{}),verificationMethod:pick.verification?.method||null,record:pick.record?{...pick.record}:null});
  }
  for(const pick of ready){
    const row=Array.isArray(trackedRecords)?trackedRecords.find(row=>row.league===game.league&&row.analyst?.id===pick.analyst.id):null;
    if(row && [row.wins,row.losses,row.draws,row.voids,row.awaiting].every(value=>count(value)!==null))pick.localRecord={wins:row.wins,losses:row.losses,draws:row.draws,voids:row.voids,awaiting:row.awaiting,from:date(row.from),through:date(row.through)};
  }
  // Preserve the curator's order. Never rank by a hot streak or silently choose
  // three high win percentages from a larger pool after the outcomes are known.
  panel.picks = ready.slice(0,3);
  if (ready.length > 3) panel.issues.push('Only the first three eligible curated analysts are displayed. No performance ranking is applied.');
  if (!panel.picks.length) {
    if (panel.withheldCount) { panel.status='stale'; panel.note='Previously entered picks need review for freshness, start time, or opponent changes. No current selections shown.'; }
    else if (panel.issues.length) panel.note='No valid picks available for this matchup. Source evidence needs review; coverage may be incomplete.';
    return panel;
  }
  if(ready.some(pick=>pick.verificationMethod))panel.mode='verified';
  else if(ready.some(pick=>pick.localRecord))panel.mode='reviewed';
  panel.status = panel.withheldCount || panel.issues.length || panel.picks.length < 2 ? 'partial' : 'available';
  panel.note = panel.mode==='verified'?'Source-verified outright selections; checks may be delayed. Agreement is not a probability; accuracy is not profit.':panel.mode==='reviewed'?'Reviewed outright selections with locally tracked results; checks may be delayed. Agreement is not a probability; accuracy is not profit.':'Manually curated outright selections. Records describe past results, not profit or a guarantee.';
  if (ready.some(p=>p.displayApproval&&now-Date.parse(p.checkedAt)>maxAgeMs)) panel.note += ' Original pre-fight verification retained for this exact bout; not newly rechecked.';
  if (panel.status === 'partial') panel.note += ' Coverage is incomplete.';
  const votes = new Map();
  for (const pick of panel.picks) votes.set(pick.selectionId,(votes.get(pick.selectionId)||0)+1);
  const leaders = [...votes].sort((a,b)=>b[1]-a[1]);
  if (panel.picks.length >= 2 && leaders[0][1] > panel.picks.length/2) panel.consensus = {count:leaders[0][1],total:panel.picks.length,selectionId:leaders[0][0],selectionName:panel.picks.find(pick=>pick.selectionId===leaders[0][0]).selectionName};
  return panel;
}

function link(label,url) {
  const safe = analystSourceUrl(url);
  return safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(label)}</a>` : esc(label);
}
function localRecordMarkup(record){
  const n=record.wins+record.losses;
  return `<small class="analyst-record">Tracked here: ${record.wins}–${record.losses} · ${n} decided outright ${n===1?'pick':'picks'} · ${record.draws} draws · ${record.voids} voids · ${record.awaiting} awaiting${record.from&&record.through?` · ${esc(record.from)} to ${esc(record.through)}`:''}${n<100?' · Small sample':''}. Prospective local record only.</small>`;
}
function recordMarkup(record) {
  if (!record) return '<small class="analyst-record">Record unavailable; no verified history supplied.</small>';
  const recordText = `${record.wins}–${record.losses}${record.draws === null?'':`–${record.draws} draws`}`;
  return `<small class="analyst-record">${esc(recordText)} · ${esc(record.decidedPicks)} decided outright picks · ${esc(record.from)} to ${esc(record.through)} · ${esc(record.scope)}${record.draws===null?' · Draws not reported':''}${record.voids===null?' · Voids not reported':` · ${esc(record.voids)} voids`}${record.decidedPicks<100?' · Small sample':''} · ${link('Record source',record.sourceUrl)}</small>`;
}
/** Render only this module's validated panel. All manual text is escaped. */
export function renderAnalystPicks(panel) {
  if (!panel || panel.status === 'not-applicable') return '';
  const picks = Array.isArray(panel.picks) ? panel.picks.slice(0,3) : [];
  const links = Array.isArray(panel.sourceLinks) ? panel.sourceLinks : [];
  return `<section class="analyst-picks analyst-picks-${['available','partial','unavailable','stale'].includes(panel.status)?panel.status:'unavailable'}" aria-label="Attributed outright analyst picks"><div class="section-heading"><h4>Analyst picks</h4><span>ML ONLY · ${panel.mode==='verified'?'VERIFIED':panel.mode==='reviewed'?'REVIEWED':'MANUAL'}</span></div>${picks.length?'<div class="analyst-grid">':''}${picks.map(pick=>`<div class="analyst-pick"><div><b>${esc(pick.analyst?.name)}</b> <span>${esc(pick.analyst?.outlet)}</span> · Outright pick: <strong>${esc(pick.selectionName)}</strong></div><small>${link('Pick source',pick.sourceUrl)} · ${pick.publishedAt?'Published '+esc(pick.publishedAt):'Publication time unavailable'} · Verified ${esc(pick.checkedAt)}</small>${pick.localRecord?localRecordMarkup(pick.localRecord):recordMarkup(pick.record)}</div>`).join('')}${picks.length?'</div>':''}${panel.consensus?`<p class="analyst-consensus">${esc(panel.consensus.count)} of ${esc(panel.consensus.total)} favor ${esc(panel.consensus.selectionName)}. Agreement is not a win probability.</p>`:''}<p class="analyst-note">${esc(panel.note)}</p>${links.length?`<div class="analyst-source-links">${links.map(source=>link(source.label,source.url)).join(' · ')}</div>`:''}</section>`;
}


// The panel contains server-validated picks. Recheck display context and freshness
// here so a retained browser snapshot cannot keep a badge after its safe window.
export function renderAnalystBadges(game,team,{now=Date.now()}={}) {
  const panel=game?.analystPicks,start=Date.parse(game?.startsAt||'');
  if(!SPORTS.has(game?.league)||game.status!=='scheduled'||game.sample||game.timeTbd||game.scoreboardStale||!Number.isFinite(start)||!Number.isFinite(now)||previewPickStale(game,start,now)||!['available','partial'].includes(panel?.status)||!id(team?.id)||!game.teams?.some(t=>t.id===team.id))return '';
  const seen=new Set();
  const picks=(Array.isArray(panel.picks)?panel.picks:[]).filter(pick=>{
    if(!badgeCandidate(game,pick,now)||pick.selectionId!==team.id||seen.has(pick.analyst.id))return false;
    seen.add(pick.analyst.id);return true;
  // Display-only cap; the panel and stored review records are never mutated.
  }).slice(0,4);
  return analystBadgeMarkup(picks,team);
}
export function renderPreviewFavoriteBadge(game,team,{now=Date.now(),approvedUfc=false}={}){
  const market=visibleMarketFavorite(game,now);
  if(!market)return approvedUfc?(renderApprovedUfcPreviewBadges(game,{now})[game?.teams?.findIndex(t=>t.id===team?.id)]||''):renderAnalystBadges(game,team,{now});
  if(team?.id!==market.selectionId)return '';
  const label=`Market Favorite · Polymarket · ${market.percent}% implied win probability`;
  return `<span class="analyst-pick-badges"><span class="analyst-pick-badge market-favorite-badge" title="${esc(label)}" aria-label="${esc(label)}"><strong>${market.percent}%</strong><span class="market-favorite-source">Polymarket</span></span></span>`;
}
function badgeCandidate(game,pick,now){
  const age=now-Date.parse(timestamp(pick?.checkedAt)||''),name=text(pick?.analyst?.name,80),outlet=text(pick?.analyst?.outlet,80);
  if(!pick||!id(pick.id)||!id(pick.analyst?.id)||(pick.publishedAt!=null&&!timestamp(pick.publishedAt)))return false;
  const approved=Boolean(pick.displayApproval&&currentUfcReceipt(game,pick));
  return pick.market==='moneyline'&&Boolean(name&&outlet&&analystSourceUrl(pick.sourceUrl))&&Number.isFinite(age)&&age>=0&&(age<=3*DAY||approved)&&(!pick.displayApproval||approved);
}
function analystBadgeMarkup(picks,team){
  if(!picks.length)return '';
  return `<span class="analyst-pick-badges" data-pick-team-id="${esc(team.id)}">${picks.map(pick=>{
    const name=pick.analyst.name.trim(),parts=name.split(/\s+/),shortName=pick.analyst.id==='bang-the-book-nhl'?'BTB':/\bMMA\b/i.test(name)?name:parts.at(-1);
    const detail=`${name} (${pick.analyst.outlet}) picks ${team.name} to win. ${pick.publishedAt?'Published '+pick.publishedAt:'Publication time unavailable'}. Verified ${pick.checkedAt}. Open original source.`;
    return `<a class="analyst-pick-badge" href="${esc(analystSourceUrl(pick.sourceUrl))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="${esc(detail)}" title="${esc(detail)}">${esc(shortName.toUpperCase())} PICK</a>`;
  }).join('')}</span>`;
}

// The featured preview uses the same vetted bout receipt as the approved live pick,
// but never accepts older legacy/unreviewed panel entries. Keep the cap per bout.
export function renderApprovedUfcPreviewBadges(game,{now=Date.now()}={}){
  const occurrence=ufcOccurrence(game),panel=game?.analystPicks;
  if(!occurrence||game.status!=='scheduled'||game.displayFrozen||game.displayBuffering||game.phaseUncertain||(game.ufcPhase&&game.ufcPhase!=='prefight')||/cancel|postpon|suspend|abandon|delay/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`)||!Number.isFinite(now)||Date.parse(occurrence.startsAt)<now-DAY||!['available','partial'].includes(panel?.status)||!Array.isArray(panel.picks))return ['',''];
  const eligible=panel.picks.filter(pick=>{
    if(!badgeCandidate(game,pick,now)||!pick.displayApproval||!occurrence.participantIds.includes(pick.selectionId))return false;
    const published=pick.publishedAt==null?null:Date.parse(timestamp(pick.publishedAt)||'');
    return published===null||published<=Date.parse(pick.checkedAt)&&published<Date.parse(pick.displayApproval.lockAt);
  });
  const choices=new Map(),ids=new Map(),conflicts=new Set();
  for(const pick of eligible){
    const key=pick.analyst.id,prior=choices.get(key),priorId=ids.get(pick.id);
    if(prior&&prior.selectionId!==pick.selectionId)conflicts.add(key);
    if(priorId&&priorId!==key){conflicts.add(key);conflicts.add(priorId);}
    if(!prior)choices.set(key,pick);
    if(!priorId)ids.set(pick.id,key);
  }
  const picks=[...choices.values()].filter(p=>!conflicts.has(p.analyst.id)).slice(0,4);
  return game.teams.map(team=>analystBadgeMarkup(picks.filter(p=>p.selectionId===team.id),team));
}

// Live UFC badges use only source-verified selections checked before the exact
// card/segment start. Late reviews and current result-dependent records never
// enter this panel. Cold/reconnected displays can reconstruct this safe subset.
export function liveUfcAnalystPicks(game,document,{now=Date.now(),approvedEntries=null}={}){
 if(game?.league!=='UFC'||game.status!=='inprogress')return null;
 const start=providerEventTimestamp(game.startsAt);
 if(!start)return null;
 const panel=analystPicks({...game,status:'scheduled'},document,{now,trackedRecords:[],approvedEntries});
 const picks=panel.picks.filter(p=>Date.parse(p.checkedAt)<Date.parse(start)).map(({record,localRecord,...p})=>p);
 return picks.length?{...panel,picks,gameId:game.id,startsAt:start,participantIds:game.teams.map(t=>t.id).sort(),preFightOnly:true}:null;
}
export function renderLiveUfcAnalystBadges(game,team,{now=Date.now()}={}){
 const panel=game?.liveUfcPicks,start=providerEventTimestamp(game?.startsAt),participants=(game?.teams||[]).map(t=>t.id).sort();
 if(game?.league!=='UFC'||game.status!=='inprogress'||game.scoreboardStale||!panel?.preFightOnly||panel.gameId!==game.id||panel.startsAt!==start||JSON.stringify(panel.participantIds)!==JSON.stringify(participants))return '';
 const picks=(panel.picks||[]).filter(p=>Date.parse(p.checkedAt)<Date.parse(start)&&(!p.publishedAt||Date.parse(p.publishedAt)<Date.parse(start)));
 return renderAnalystBadges({...game,status:'scheduled',analystPicks:{...panel,picks}},team,{now});
}

// Separate read-only live-team display validation. This does not widen the
// existing import, approval, grading or scheduled-preview sports directory.
const LIVE_TEAM_SPORTS=new Set(LIVE_TEAM_LEAGUES);
function liveTeamContext(game,now){
 const identity=teamGameIdentity(game),start=providerEventTimestamp(game?.startsAt),at=Date.parse(start||'');
 return identity&&game.status==='inprogress'&&!game.sample&&!game.timeTbd&&!game.scoreboardStale&&!game.selectedSnapshot&&!/cancel|postpon|suspend|abandon|delay/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`)&&Number.isFinite(now)&&at<=now&&now-at<=DAY?{identity,start}:null;
}
export function liveTeamAnalystPicks(game,document,{now=Date.now(),approvedEntries=null}={}){
 const context=liveTeamContext(game,now);
 if(!context||document?.version!==1||!Array.isArray(document.picks)||document.picks.length>500||!Array.isArray(approvedEntries))return null;
 const participants=game.teams.map(t=>t.id).sort(),normalized=document.picks.map(p=>normalizePick(p,LIVE_TEAM_SPORTS)).filter(Boolean),picks=[];
 for(const p of normalized){
  if(p.league!==game.league||p.eventId!==game.id||p.startsAt!==context.start||JSON.stringify(p.participantIds)!==JSON.stringify(participants)||normalized.filter(x=>x.id===p.id).length!==1||normalized.filter(x=>x.league===p.league&&x.eventId===p.eventId&&x.analyst.id===p.analyst.id).length!==1)continue;
  const checked=Date.parse(p.checkedAt),start=Date.parse(context.start),rows=approvedEntries.filter(e=>e?.pick?.id===p.id);
  if(rows.length!==1||checked>=start||now<checked||now-checked>3*DAY)continue;
  const e=rows[0],approved=timestamp(e.approvedAt),first=timestamp(e.firstSeenAt),lock=timestamp(e.lockAt);
  if(e.status!=='approved'||e.withdrawn===true||e.withdrawnAt!=null||e.pick.withdrawn===true||e.pick.withdrawnAt!=null||JSON.stringify(normalizePick(e.pick,LIVE_TEAM_SPORTS))!==JSON.stringify(p)||e.rightsStatus!==(p.verification?'not-claimed-factual-summary':'curator-confirmed')||!approved||!first||!lock||Date.parse(lock)!==start||Date.parse(first)>Date.parse(approved)||Date.parse(approved)>checked)continue;
  const selectionName=text(game.teams.find(t=>t.id===p.selectionId)?.name,160);if(!selectionName)continue;
  picks.push({id:p.id,analyst:{...p.analyst},selectionId:p.selectionId,selectionName,market:'moneyline',sourceUrl:p.sourceUrl,publishedAt:p.publishedAt,checkedAt:p.checkedAt,displayApproval:{kind:'approved-team-pregame',identity:context.identity,gameId:game.id,startsAt:context.start,approvedAt:approved,lockAt:lock,checkedAt:p.checkedAt}});
 }
 return picks.length?{preGameOnly:true,identity:context.identity,gameId:game.id,startsAt:context.start,picks}:null;
}
export function renderLiveTeamAnalystBadges(game,team,{now=Date.now()}={}){
 const context=liveTeamContext(game,now),panel=game?.liveTeamPicks;
 if(!context||!panel?.preGameOnly||panel.identity!==context.identity||panel.gameId!==game.id||panel.startsAt!==context.start||!game.teams.some(t=>t.id===team?.id))return '';
 const all=Array.isArray(panel.picks)?panel.picks:[],picks=all.filter(p=>{
  const r=p?.displayApproval,checked=Date.parse(timestamp(p?.checkedAt)||''),published=p?.publishedAt==null?null:Date.parse(timestamp(p.publishedAt)||''),approved=Date.parse(timestamp(r?.approvedAt)||''),lock=Date.parse(timestamp(r?.lockAt)||'');
  return id(p?.id)&&id(p.analyst?.id)&&text(p.analyst.name,80)&&text(p.analyst.outlet,80)&&p.selectionId===team.id&&p.market==='moneyline'&&analystSourceUrl(p.sourceUrl)&&Number.isFinite(checked)&&checked<=now&&now-checked<=3*DAY&&(published===null||Number.isFinite(published)&&published<=checked&&published<lock)&&r?.kind==='approved-team-pregame'&&r.identity===context.identity&&r.gameId===game.id&&r.startsAt===context.start&&r.checkedAt===p.checkedAt&&Number.isFinite(approved)&&approved<=checked&&checked<lock&&lock===Date.parse(context.start)&&all.filter(x=>x?.id===p.id).length===1&&all.filter(x=>x?.analyst?.id===p.analyst.id).length===1;
 }).slice(0,4);
 if(!picks.length)return '';
 return `<span class="analyst-pick-badges" data-pick-team-id="${esc(team.id)}">${picks.map(p=>{const name=p.analyst.name.trim(),shortName=p.analyst.id==='bang-the-book-nhl'?'BTB':name.split(/\s+/).at(-1),detail=`${name} (${p.analyst.outlet}) picked ${team.name} to win before the game. Verified ${p.checkedAt}. Open original source.`;return `<a class="analyst-pick-badge" href="${esc(analystSourceUrl(p.sourceUrl))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="${esc(detail)}" title="${esc(detail)}">${esc(shortName.toUpperCase())} PICK</a>`;}).join('')}</span>`;
}


// TV presentation only. A poll or returning to an already-viewed matchup
// must not replay a pick's entrance or affect the review/approval rules.
export function stampNewAnalystBadges(root,gameId,shown){
 if(!gameId||!shown?.has||!shown?.add||!root?.querySelectorAll)return;
 for(const badge of root.querySelectorAll('.analyst-pick-badge')){
  const team=badge.closest?.('[data-pick-team-id]')?.dataset?.pickTeamId;
  const url=badge.getAttribute?.('href');
  if(!team||!url)continue;
  const key=JSON.stringify([gameId,team,url,badge.textContent]);
  if(shown.has(key))continue;
  if(shown.size>=256)shown.delete(shown.values().next().value);
  shown.add(key);
  badge.setAttribute('data-analyst-entrance','once');
 }
}
