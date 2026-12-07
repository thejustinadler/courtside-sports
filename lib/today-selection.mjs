import {scheduleDate,scheduleWindow} from './schedule.mjs';
export const BULK_LEAGUES=Object.freeze(['NFL','NHL','UFC']);
const zone={timeZone:'America/Toronto'};
const MAX_AGE=20*60*1000;
const fresh=(value,now)=>{const stamp=Date.parse(value);return Number.isFinite(stamp)&&stamp<=now+60000&&now-stamp<=MAX_AGE;};
const blocked=game=>/cancel|postpon|suspend|abandon/i.test(`${game.status} ${game.scheduleStatus||''} ${game.statusLabel||''}`);
export const todayPickKey=game=>game.league==='UFC'&&game.eventId?`ufc-card:${game.eventId}`:game.id;
// Completeness is deliberately conservative: missing/failed date requests are
// not evidence of an empty slate. Retained selection snapshots are never a source.
export function todaySelection(feed={},now=Date.now()){
  const date=scheduleWindow({...zone,lookaheadDays:3},now).startDate;
  const next=new Date(`${date}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);
  const tomorrow=next.toISOString().slice(0,10);
  const leagues=BULK_LEAGUES.map(league=>{
    const source=feed.sources?.find(row=>row.league===league);
    let reason='';
    if(feed.provider!=='espn')reason='This source does not supply verified daily coverage.';
    else if(!source)reason='Source not loaded. Enable this league in Settings and save, then reload.';
    else if(feed.stale||source.stale||!fresh(source.fetchedAt,now))reason='Source is stale or unavailable. Reload to try again.';
    else if(source.error||!Number.isInteger(source.requestedDates)||source.requestedDates<1||source.successfulDates!==source.requestedDates)reason='Source coverage is incomplete. Reload to try again.';
    else if(feed.sourceDatePinned||!feed.scheduleWindow?.days?.includes(date)||!feed.scheduleWindow.days.includes(tomorrow))reason='Source coverage does not span today in Toronto. Reload to try again.';
    const candidates=(feed.games||[]).filter(game=>game.league===league&&!game.selectedSnapshot&&scheduleDate(game,zone)===date);
    if(!reason&&candidates.some(game=>game.scoreboardStale||!fresh(game.scoreboardFetchedAt,now)))reason='Today’s source contains stale or unavailable games. Reload to try again.';
    const ids=reason?[]:[...new Set(candidates.filter(game=>['scheduled','inprogress'].includes(game.status)&&!blocked(game)&&(league!=='UFC'||game.eventId)).map(todayPickKey).filter(Boolean))];
    return {league,available:!reason,reason,count:reason?null:ids.length,ids};
  });
  return {date,timeZone:zone.timeZone,leagues};
}
// All-or-nothing: neither an unavailable league nor the 32-slot limit can
// silently produce a partial lineup. Existing pick order is preserved.
export function addTodaySelection(selectedIds,chosenLeagues,summary,limit=32){
  const chosen=[...new Set(chosenLeagues)];
  if(!chosen.length)return {ok:false,error:'Choose NFL, NHL or UFC first.'};
  const rows=chosen.map(league=>summary.leagues.find(row=>row.league===league));
  if(rows.some(row=>!row?.available))return {ok:false,error:'Nothing added. One or more selected sports are unavailable. Reload or uncheck them and try again.'};
  const ids=[...new Set([...selectedIds,...rows.flatMap(row=>row.ids)])];
  if(ids.length>limit)return {ok:false,error:`Nothing added. This would select ${ids.length} games/cards; the limit is ${limit}. Remove picks or choose fewer sports.`};
  return {ok:true,ids,added:ids.length-new Set(selectedIds).size};
}
