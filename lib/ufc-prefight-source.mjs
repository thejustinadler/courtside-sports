import {normalizeUFCOdds,ODDS_MAX_AGE_MS} from './odds.mjs';
import {ufcBoutIdentity} from './ufc-winner.mjs';
const LIMIT=2*1024*1024,id=v=>typeof v==='string'&&/^\d+$/.test(v)?v:null;
export const UFC_PREFIGHT_PAGE_TTL=60000;
export const ufcPrefightPageUrl=eventId=>id(eventId)?`https://www.espn.com/mma/fightcenter/_/id/${eventId}`:null;
// The observed live FightCenter labels stats.odds "Pre-Fight Odds". Its
// separate same-athlete Moneyline entry must agree. Never execute page scripts.
export function parseUfcPrefightPage(html){
 if(typeof html!=='string'||Buffer.byteLength(html)>LIMIT||!/class="[^"]*MMAMatchup__Label[^"]*">Pre-Fight Odds<\/div>/.test(html))throw Error('Labelled pre-fight odds unavailable.');
 const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(s=>/window\[['"]__espnfitt__['"]\]\s*=/.test(s));
 if(scripts.length!==1)throw Error('Ambiguous FightCenter page data.');
 const payload=scripts[0].split(/window\[['"]__espnfitt__['"]\]\s*=/);if(payload.length!==2)throw Error('Ambiguous FightCenter page data.');
 const page=JSON.parse(payload[1].trim().replace(/;$/,''))?.page,g=page?.content?.gamepackage,event=g?.hdr?.evt;
 if(!id(event?.id)||page?.meta?.canonical!==ufcPrefightPageUrl(event.id)||!Array.isArray(g.cardSegs)||g.cardSegs.length>8)throw Error('FightCenter identity unavailable.');
 const rows=[];
 for(const segment of g.cardSegs)for(const match of Array.isArray(segment.mtchs)?segment.mtchs:[]){
  if(rows.length>=64)throw Error('FightCenter bout limit exceeded.');
  const sides=[match.awy,match.hme];
  if(!id(match.id)||sides.some(s=>!id(s?.id)||s.uid!==`s:3301~a:${s.id}`||s.stats?.isPre!==false||typeof s.stats?.odds!=='string'))continue;
  const clean=sides.map(s=>{
   const markets=s.bets?.odds?.filter(m=>m?.type==='moneyline'&&m.displayName==='Moneyline'&&m.abbreviation==='ML');
   const m=markets?.length===1?markets[0]:null;
   if(!m||m.values?.length!==1||m.values[0]?.odds!==s.stats.odds)return null;
   return {id:s.id,provider:{id:s.bets.provider?.id,name:s.bets.provider?.name},price:s.stats.odds};
  });
  if(clean.some(s=>!s)||clean[0].id===clean[1].id||clean[0].provider.id!==clean[1].provider.id||clean[0].provider.name!==clean[1].provider.name)continue;
  rows.push({competitionId:match.id,sides:clean});
 }
 // Strict output allowlist: no state, winner, clock, record, stats or links.
 return {eventId:event.id,eventDate:event.dt,label:'Pre-Fight Odds',rows};
}
export async function readUfcPrefightPage(response){
 if(Number(response.headers?.get('content-length'))>LIMIT)throw Error('FightCenter page too large.');
 if(!response.body?.getReader)return parseUfcPrefightPage(await response.text());
 const reader=response.body.getReader(),chunks=[];let bytes=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>LIMIT){await reader.cancel();throw Error('FightCenter page too large.');}chunks.push(value);}}finally{reader.releaseLock();}
 return parseUfcPrefightPage(Buffer.concat(chunks).toString('utf8'));
}
export function fightcenterPreFightOdds(page,raw,game,{checkedAt,detailCheckedAt,now=Date.now(),stale=false}={}){
 const checked=Date.parse(checkedAt||''),detail=Date.parse(detailCheckedAt||''),start=Date.parse(game?.startsAt||'');
 if(!ufcBoutIdentity(game)||game.status!=='inprogress'||game.scoreboardStale||game.selectedSnapshot||game.timeTbd||game.sample||stale||![checked,detail,start,now].every(Number.isFinite)||checked>now||detail>now||now-checked>UFC_PREFIGHT_PAGE_TTL||now-detail>ODDS_MAX_AGE_MS||start>now||now-start>86400000)return null;
 if(page?.label!=='Pre-Fight Odds'||page.eventId!==game.eventId||String(raw?.event?.id)!==game.eventId||Date.parse(page.eventDate)!==Date.parse(raw.event.date)||Date.parse(page.eventDate)!==Date.parse(game.cardStartsAt))return null;
 const matches=page.rows?.filter(r=>r.competitionId===game.competitionId),bouts=Object.values(raw.cards||{}).flatMap(c=>Array.isArray(c.competitions)?c.competitions:[]).filter(c=>String(c.id)===game.competitionId);
 if(matches?.length!==1||bouts.length!==1||Date.parse(bouts[0].date)!==start||bouts[0].competitors?.length!==2)return null;
 const sides=matches[0].sides;
 if(sides?.length!==2||!game.teams.every(t=>sides.filter(s=>s.id===t.id).length===1&&bouts[0].competitors.filter(c=>String(c.id)===t.id&&String(c.athlete?.id)===t.id).length===1))return null;
 if(sides[0].provider?.id!==sides[1].provider?.id||sides[0].provider?.name!==sides[1].provider?.name)return null;
 // Reuse the established book priority/price formatter only after independent
 // labelled pre-fight provenance. The generic live-odds gate is unchanged.
 const side=s=>({athlete:{$ref:`https://sports.core.api.espn.com/v2/sports/mma/athletes/${s.id}`},moneyLine:s.price});
 const odds=normalizeUFCOdds({items:[{provider:sides[0].provider,awayAthleteOdds:side(sides[0]),homeAthleteOdds:side(sides[1])}]},{...game,status:'scheduled'},{checkedAt,now});
 return odds?{...odds,provenance:'espn-fightcenter-labelled-prefight',eventId:game.eventId,competitionId:game.competitionId,startsAt:game.startsAt,cardStartsAt:game.cardStartsAt}:null;
}
