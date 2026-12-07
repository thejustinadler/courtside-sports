// ESPN scoreboard competition.situation reports remaining timeouts by home/away,
// not by competitor order. Preserve the atomic delayed scoreboard snapshot.
const count=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=3?v:typeof v==='string'&&/^[0-3]$/.test(v)?Number(v):null;
export function normalizeFootballTimeouts(s,game){
 if(!['NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||!s||!game.scoreboardFetchedAt)return null;
 const teams=game.teams||[];
 if(teams.length!==2||new Set(teams.map(t=>t.id)).size!==2||teams.filter(t=>t.homeAway==='home').length!==1||teams.filter(t=>t.homeAway==='away').length!==1)return null;
 const remaining=Object.fromEntries(teams.map(t=>[t.id,count(s[t.homeAway+'Timeouts'])]));
 return {gameId:game.id,competitionId:game.competitionId,fetchedAt:game.scoreboardFetchedAt,period:game.period,remaining,source:'ESPN scoreboard situation'};
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderFootballTimeouts(game,team){
 const x=game?.footballTimeouts;
 if(!['NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||game.scoreboardStale||game.displayFrozen||!x||x.gameId!==game.id||x.competitionId!==game.competitionId||x.fetchedAt!==game.scoreboardFetchedAt||x.period!==game.period||!game.teams?.some(t=>t.id===team?.id))return '';
 const n=x.remaining?.[team.id];if(typeof n!=='number'||count(n)===null)return '';
 return `<span class="football-timeouts" data-timeout-team="${esc(team.id)}" data-timeouts="${n}" role="img" aria-label="${esc(team.name)}: ${n} timeout${n===1?'':'s'} remaining">${Array.from({length:3},(_,i)=>`<i class="timeout-mark${i<n?' available':''}" aria-hidden="true"></i>`).join('')}</span>`;
}
