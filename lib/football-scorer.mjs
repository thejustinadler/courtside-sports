import {safeHeadshot} from './images.mjs';
// Exact ESPN core-play scorer proof. No commentary/name parsing, roster fetch,
// totals, odds or result fields are taken from this supplementary response.
const list=x=>Array.isArray(x)?x:[];
const id=x=>typeof x==='string'&&/^\d+$/.test(x)?x:null;
const slug=g=>({NFL:'nfl',NCAAF:'college-football'})[g?.league];
const td=p=>p?.scoringPlay===true&&p.scoringType?.name==='touchdown'&&/^(Passing|Rushing|Punt Return|Kickoff Return|Interception Return|Fumble Return|Blocked Punt Return|Blocked Field Goal Return) Touchdown$/.test(p.type?.text||'');
const plays=raw=>Array.isArray(raw?.plays)?raw.plays:[...list(raw?.drives?.previous),...(raw?.drives?.current?[raw.drives.current]:[])].flatMap(d=>list(d?.plays));
export const FOOTBALL_SCORER_WINDOW_MS=180000,FOOTBALL_SCORER_RETRY_MS=30000,FOOTBALL_SCORER_BUDGET_MS=1200,FOOTBALL_SCORER_MAX_PER_UPDATE=2;
function path(ref){try{const u=new URL(ref);return ['http:','https:'].includes(u.protocol)&&u.hostname==='sports.core.api.espn.com'&&!u.username&&!u.password&&!u.port&&!u.hash?u.pathname:null;}catch{return null;}}
function context(raw,g){
 if(!slug(g)||!id(g.eventId)||!id(g.competitionId)||g.id!==`espn-${g.league}-${g.competitionId}`||g.scoreboardStale||g.statsStale||g.displayFrozen)return null;
 const cs=list(raw?.header?.competitions),c=cs.length===1?cs[0]:null,teams=list(g.teams).map(t=>id(t.id)).sort(),source=list(c?.competitors).map(t=>id(t.id)).sort();
 if(raw?.header?.id!==g.eventId||c?.id!==g.competitionId||!Number.isFinite(Date.parse(g.startsAt))||Date.parse(c.date)!==Date.parse(g.startsAt)||teams.length!==2||!teams.every(Boolean)||new Set(teams).size!==2||JSON.stringify(source)!==JSON.stringify(teams))return null;
 if(!['inprogress','final'].includes(g.status)||!['in','post'].includes(c.status?.type?.state))return null;
 for(const t of g.teams)if(!['home','away'].includes(t.homeAway)||list(c.competitors).find(s=>s.id===t.id)?.homeAway!==t.homeAway)return null;
 const year=raw.header.season?.year;if(!Number.isInteger(year)||year<2000||year>2100)return null;
 return {competition:c,year,key:JSON.stringify([g.league,g.eventId,g.competitionId,g.startsAt,teams])};
}
function sourcePlay(raw,g,pid){
 const rows=plays(raw).filter(p=>p?.id===pid),scores=list(raw.scoringPlays).filter(p=>p?.id===pid);if(rows.length!==1||scores.length!==1)return null;
 const p=rows[0],s=scores[0];if(!Number.isFinite(Date.parse(p.wallclock))||Date.parse(p.wallclock)<Date.parse(g.startsAt))return null;if(!td(p)||s.scoringType?.name!=='touchdown'||p.type?.text!==s.type?.text||p.type?.id!==s.type?.id||p.isPenalty===true||list(p.participants).length)return null;
 const tid=id(s.team?.id);if(!g.teams.some(t=>t.id===tid))return null;
 for(const k of ['awayScore','homeScore'])if(!Number.isSafeInteger(p[k])||p[k]<0||s[k]!==p[k])return null;
 for(const t of g.teams)if(!Number.isFinite(t.score)||t.score<p[t.homeAway+'Score'])return null;
 return {p,s,tid};
}
export function footballScorerUrl(g,pid){return slug(g)&&id(g.eventId)&&id(g.competitionId)&&id(pid)?`https://sports.core.api.espn.com/v2/sports/football/leagues/${slug(g)}/events/${g.eventId}/competitions/${g.competitionId}/plays/${pid}`:null;}
export function verifiedFootballScorer(core,raw,g,pid){
 const ctx=context(raw,g),source=ctx&&sourcePlay(raw,g,pid);if(!source||!core||!td(core)||core.isPenalty===true)return null;
 const {p,tid}=source,root=`/v2/sports/football/leagues/${slug(g)}`;
 if(core.id!==pid||path(core.$ref)!==`${root}/events/${g.eventId}/competitions/${g.competitionId}/plays/${pid}`||path(core.team?.$ref)!==`${root}/seasons/${ctx.year}/teams/${tid}`)return null;
 for(const k of ['text','statYardage','awayScore','homeScore','wallclock'])if(core[k]!==p[k])return null;
 if(core.type?.id!==p.type?.id||core.type?.text!==p.type?.text||core.period?.number!==p.period?.number||core.clock?.displayValue!==p.clock?.displayValue||!Number.isFinite(Date.parse(p.wallclock)))return null;
 const people=list(core.participants).map(x=>({role:x?.type,id:path(x?.athlete?.$ref)?.match(new RegExp(`^${root}/seasons/${ctx.year}/athletes/(\\d+)$`))?.[1]||null}));
 const scorers=people.filter(p=>p.role==='scorer');if(scorers.length!==1||!scorers[0].id)return null;const aid=scorers[0].id,roles=people.filter(p=>p.id===aid).map(p=>p.role);
 // The explicit scorer role is mandatory even when a unique receiver/returner exists.
 if(roles.some(r=>['patScorer','kicker'].includes(r)))return null;
 if(p.type.text==='Passing Touchdown'&&(!roles.includes('receiver')||roles.includes('passer')))return null;
 if(p.type.text==='Rushing Touchdown'&&!roles.includes('rusher'))return null;
 const found=[];for(const group of list(raw.boxscore?.players))for(const category of list(group.statistics))for(const row of list(category.athletes))if(row?.athlete?.id===aid)found.push({teamId:group.team?.id,athlete:row.athlete});
 if(!found.length||found.some(x=>x.teamId!==tid)||new Set(found.map(x=>x.athlete.displayName)).size!==1||typeof found[0].athlete.displayName!=='string'||!found[0].athlete.displayName.trim())return null;
 const a=found[0].athlete,images=new Set(found.map(x=>x.athlete.headshot?.href).filter(Boolean));
 // Copy only identity and the already supplied summary headshot; no core totals.
 const athlete={id:aid,displayName:a.displayName,team:{id:tid}};if(images.size===1){const image=safeHeadshot([...images][0]);if(image&&new URL(image).pathname===`/i/headshots/${slug(g)}/players/full/${aid}.png`)athlete.headshot={href:image};}
 return {type:'scorer',athlete};
}
export class FootballScorerLookup{
 constructor(){this.records=new Map();}
 async enrich(raw,g,{resource,now=Date.now(),budget}={}){
  const entered=Date.now(),ctx=context(raw,g);if(!ctx||!Number.isFinite(now)||typeof resource!=='function')return raw;
  // Same eight latest source plays as the normalizer; never hydrate a history list.
  const recent=[...plays(raw)].reverse().slice(0,8),replacements=new Map();
  for(const row of recent){const pid=id(row?.id),source=pid&&sourcePlay(raw,g,pid);if(!source)continue;
   const key=ctx.key+':'+pid;let rec=this.records.get(key);if(rec&&now<rec.first){this.records.delete(key);rec=null;}
   let proof=rec?.data&&verifiedFootballScorer(rec.data,raw,g,pid);
   if(!proof){const age=now-Date.parse(row.wallclock),live=g.status==='inprogress'&&ctx.competition.status?.type?.state==='in'&&ctx.competition.status?.type?.completed!==true;
    if(live&&!rec&&(!budget||budget.remaining<=0||Date.now()>=budget.deadline)){rec={first:now,last:now,attempts:2,data:null};this.records.set(key,rec);}
    if(live&&Number.isFinite(age)&&age>=0&&age<=FOOTBALL_SCORER_WINDOW_MS&&budget?.remaining>0&&Date.now()<budget.deadline&&(!rec||rec.attempts<2&&now-rec.last>=FOOTBALL_SCORER_RETRY_MS)){
     if(!rec){rec={first:now,last:now,attempts:0,data:null};this.records.set(key,rec);}rec.last=now;rec.attempts++;budget.remaining--;
     let result;try{result=await resource(footballScorerUrl(g,pid),FOOTBALL_SCORER_RETRY_MS,{deadline:budget.deadline});}catch{}
     if(Date.now()<=budget.deadline&&result&&!result.error&&!result.stale&&(!Number.isFinite(result.fetchedMs)||result.fetchedMs<=now+Math.max(0,Date.now()-entered))){proof=verifiedFootballScorer(result.data,raw,g,pid);if(proof){
      // Retain only fields needed to revalidate the exact ruling, never core statistics.
      const d=result.data;rec.data=Object.fromEntries(['$ref','id','team','text','statYardage','awayScore','homeScore','wallclock','type','period','clock','scoringPlay','scoringType','isPenalty'].map(k=>[k,structuredClone(d[k])]));
      rec.data.participants=list(d.participants).map(p=>({type:p.type,athlete:{$ref:p.athlete?.$ref}}));
     }}
    }
   }
   if(proof)replacements.set(pid,proof);
  }
  for(const[key,r]of this.records)if(now-r.first>21600000)this.records.delete(key);
  while(this.records.size>256)this.records.delete(this.records.keys().next().value);
  if(!replacements.size)return raw;
  const out=structuredClone(raw);for(const p of plays(out))if(replacements.has(p.id))p.participants=[structuredClone(replacements.get(p.id))];
  // Do not let the normalizer's roster fallback restore a rejected photo URL.
  for(const proof of replacements.values())for(const group of list(out.boxscore?.players))for(const category of list(group.statistics))for(const row of list(category.athletes))if(row?.athlete?.id===proof.athlete.id){if(proof.athlete.headshot)row.athlete.headshot=structuredClone(proof.athlete.headshot);else delete row.athlete.headshot;}
  return out;
 }
}
