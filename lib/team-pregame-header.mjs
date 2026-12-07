import {LIVE_TEAM_LEAGUES,liveTeamPreGameOdds} from './team-prefight-odds.mjs';
import {renderLiveTeamAnalystBadges} from './analyst-picks.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderLiveTeamPregame(game,team,{now=Date.now()}={}){
 if(!LIVE_TEAM_LEAGUES.includes(game?.league)||game.status!=='inprogress')return '';
 const odds=liveTeamPreGameOdds(game,now),line=odds?.outcomes.find(o=>o.competitorId===team.id),badges=renderLiveTeamAnalystBadges(game,team,{now});
 return `<span class="featured-team-pregame" data-pregame-team-id="${esc(team.id)}"><span class="featured-team-pregame-price"${line?` title="Last cached pre-game moneyline · ${esc(odds.provider.name)} · checked ${esc(odds.checkedAt)} · ESPN" aria-label="${esc(team.name)} pre-game moneyline ${esc(line.display)}"`:' aria-hidden="true"'}>${line?`<small>Pre-game</small> <b>${esc(line.display)}</b>`:''}</span><span class="featured-team-pregame-picks"${badges?'':' aria-hidden="true"'}>${badges}</span></span>`;
}
