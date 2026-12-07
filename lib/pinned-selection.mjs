import {ownsSelection,cardId,isCardId} from './card-selection.mjs';
import {validScheduleDate} from './schedule.mjs';
import {safeHeadshot,safeTeamLogo,safeTeamColor} from './images.mjs';
import {safeBroadcastLogo} from './broadcasts.mjs';
const leagues=['NFL','NHL','NCAAF','UFC','NBA','NCAAB'];
const text=value=>typeof value==='string'?value.slice(0,200):'';
// Persist only the single selected normalized scoreboard, not detail payloads,
// HTTP caches, arbitrary URLs, or a history of selections.
export function pinnedSnapshot(game,selectedId) {
  if(!game||!ownsSelection(game,selectedId)||!leagues.includes(game.league)||
    !new RegExp('^espn-'+game.league+'-\\d+$').test(game.id)||
    !/^\d+$/.test(game.eventId)||!/^\d+$/.test(game.competitionId)||
    !validScheduleDate(game.sourceDate)||!['scheduled','inprogress','final'].includes(game.status)||
    !Array.isArray(game.teams)||game.teams.length!==2||game.teams.some(t=>!t||typeof t.name!=='string'||typeof t.code!=='string'))return null;
  const fields=['id','eventId','competitionId','league','title','cardTitle','status','statusLabel','startsAt','cardStartsAt','segmentStartsAt','ufcSegmentLabel','sourceDate','scheduleStatus','venue','clock','clockKind','period','detail','scoreboardFetchedAt','clockNote'];
  const snapshot=Object.fromEntries(fields.map(key=>[key,game[key]===null?null:text(game[key])]));
  return {...snapshot,...(isCardId(selectedId)?{featuredForCard:cardId(game),cardSelection:{id:selectedId,title:text(game.cardTitle),mode:'snapshot'}}:{}),timeTbd:Boolean(game.timeTbd),teams:game.teams.map(t=>({
    id:text(t.id),name:text(t.name),code:text(t.code),homeAway:['home','away'].includes(t.homeAway)?t.homeAway:null,
    score:Number.isFinite(t.score)?t.score:null,color:safeTeamColor(t.color),winner:Boolean(t.winner),record:text(t.record),image:safeHeadshot(t.image),logo:safeTeamLogo(t.logo)
  })),broadcasts:(Array.isArray(game.broadcasts)?game.broadcasts:[]).filter(b=>b&&b.region==='us').slice(0,20).map(b=>({
    name:text(b.name),label:text(b.label),market:b.market==='national'?'national':'regional',region:'us',type:b.type==='streaming'?'streaming':'tv',logo:safeBroadcastLogo(b.logo),darkLogo:safeBroadcastLogo(b.darkLogo)
  })),provider:'ESPN',sample:false,stats:[],plays:[],capabilities:{stats:false,plays:false},scoreboardStale:true,selectedSnapshot:true,
  selectionNote:'Showing the selected game’s last known snapshot until the source confirms it.'};
}
