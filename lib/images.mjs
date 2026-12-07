// Only source-supplied ESPN artwork is allowed. Never manufacture asset URLs.
function espnImage(value, pathPattern) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'a.espncdn.com' &&
      !url.port && !url.username && !url.password && pathPattern.test(url.pathname)
      ? url.href : null;
  } catch { return null; }
}
export const safeHeadshot = value => espnImage(value, /^\/i\/headshots\/(?:mma|nfl|nhl|college-football|nba|mens-college-basketball)\/players\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp)$/i);
// Exact owner-selected variants, shared by every team-art surface. These local
// assets are optimized from verified official source artwork; unrelated teams
// retain the original source validation and image.
const teamLogoVariants = {
  'nhl/tb': '/team-logos/nhl-tb-white.png',
  'nfl/nyg': '/team-logos/nfl-nyg-white.png',
  'nhl/wsh': '/team-logos/nhl-wsh-historic.svg',
};
const officialVariantSources = {
  'https://a.espncdn.com/guid/49fa608f-040f-21c1-ebfb-99e8feb8b774/logos/primary_logo_white.png': teamLogoVariants['nhl/tb'],
  'https://a.espncdn.com/guid/378600ea-2397-8364-8399-b7c1606a49a7/logos/primary_logo_white.png': teamLogoVariants['nfl/nyg'],
};
export function safeTeamLogo(value) {
  if (Object.values(teamLogoVariants).includes(value)) return value;
  if (Object.hasOwn(officialVariantSources, value)) return officialVariantSources[value];
  const safe = espnImage(value, /^\/i\/teamlogos\/(?:nfl|nhl|ncaa|nba)\/[a-zA-Z0-9/_-]+\.(?:png|svg|webp)$/i);
  if (!safe) return null;
  const match = new URL(safe).pathname.match(/^\/i\/teamlogos\/(nfl|nhl)\/[^/]+\/(?:scoreboard\/)?(tb|nyg|wsh)\.(?:png|svg|webp)$/i);
  return match ? teamLogoVariants[`${match[1].toLowerCase()}/${match[2].toLowerCase()}`] || safe : safe;
}
export const safeTeamColor = (value, fallback = '#b4ed55') => typeof value === 'string' && /^#?[0-9a-f]{6}$/i.test(value) ? '#' + value.replace(/^#/, '') : fallback;

export {safeBroadcastLogo} from './broadcasts.mjs';

// Match small/wide preview marks up to the Giants reference's visible height,
// without shrinking already substantial artwork or stretching its proportions.
export function previewLogoTransform(bounds) {
  const {left,top,right,bottom}=bounds||{};
  if (![left,top,right,bottom].every(Number.isFinite)||left<0||top<0||right>1||bottom>1||right<=left||bottom<=top) return {scale:1,x:0,y:0};
  const width=right-left,height=bottom-top;
  const scale=Math.max(1,Math.min(1.6,.71875/height,1.5/width));
  return {scale,x:(.5-(left+right)/2)*100*scale,y:(.5-(top+bottom)/2)*100*scale};
}

// TV headers reserve a square 192px slot. Bound visible artwork on both axes,
// including wide wordmarks, while preserving aspect ratio and optical centering.
export function tvHeaderLogoTransform(bounds) {
  const {left,top,right,bottom}=bounds||{};
  if (![left,top,right,bottom].every(Number.isFinite)||left<0||top<0||right>1||bottom>1||right<=left||bottom<=top) return {scale:1,x:0,y:0};
  const scale=Math.min(1.6,(160/192)/(bottom-top),(180/192)/(right-left));
  return {scale,x:(.5-(left+right)/2)*100*scale,y:(.5-(top+bottom)/2)*100*scale};
}

// Explicit ESPN FBS football scoreboard team.conferenceId → published mark.
// Source group IDs were cross-checked against the 2026 ESPN FBS standings.
// Independent (18), FCS and unknown groups deliberately stay generic.
export const COLLEGE_CONFERENCE_MARKS=Object.freeze(Object.fromEntries([
 ['1','ACC','Atlantic Coast Conference','acc'],
 ['4','Big 12','Big 12 Conference','big12'],
 ['5','Big Ten','Big Ten Conference','b1g'],
 ['8','SEC','Southeastern Conference','sec'],
 ['9','Pac-12','Pac-12 Conference','pac12'],
 ['12','CUSA','Conference USA','cusa'],
 ['15','MAC','Mid-American Conference','mac'],
 ['17','MW','Mountain West Conference','mw'],
 ['37','Sun Belt','Sun Belt Conference','sbc'],
 ['151','American','American Conference','american'],
].map(([id,label,name,asset])=>[id,Object.freeze({id,label,name,src:'/conference-marks/'+asset+'.png'})])));
export function normalizeCollegeConference(team,competitorId,season) {
  const teamId=String(competitorId??''),id=String(team?.conferenceId??'');
  if(!/^\d{1,10}$/.test(teamId)||String(team?.id)!==teamId||!Object.hasOwn(COLLEGE_CONFERENCE_MARKS,id)||
      !Number.isInteger(season?.year)||season.year<2000||season.year>2100||![2,3].includes(season.type))return null;
  return {teamId,id,season:season.year,source:'espn-football-scoreboard'};
}
export function collegeMatchupConferences(game){
  if(game?.league!=='NCAAF'||game.sample||game.teams?.length!==2||game.teams[0]?.id===game.teams[1]?.id)return [];
  const rows=game.teams.map(team=>{
    const c=team?.footballConference,mark=c&&Object.hasOwn(COLLEGE_CONFERENCE_MARKS,c.id)?COLLEGE_CONFERENCE_MARKS[c.id]:null;
    return mark&&c.teamId===team.id&&c.source==='espn-football-scoreboard'&&Number.isInteger(c.season)&&c.season>=2000&&c.season<=2100?{...mark,team,season:c.season}:null;
  });
  if(rows.some(r=>!r)||rows[0].season!==rows[1].season)return [];
  // Use the display order (away, home) used by the matching header and rail rows.
  return rows[0].id===rows[1].id?[{...rows[0],team:null}]:rows;
}

const conferenceNames={2:['ACC','Atlantic Coast Conference','acc'],7:['Big Ten','Big Ten Conference','b1g'],8:['Big 12','Big 12 Conference','big12'],11:['CUSA','Conference USA','cusa'],14:['MAC','Mid-American Conference','mac'],21:['Pac-12','Pac-12 Conference','pac12'],23:['SEC','Southeastern Conference','sec'],27:['Sun Belt','Sun Belt Conference','sbc'],44:['MW','Mountain West Conference','mw'],62:['American','American Conference','american']};
export function normalizeBasketballConference(team,teamId){
 const key=/^\d{1,3}$/.test(String(team?.conferenceId??''))?String(team.conferenceId):null;
 return String(team?.id??'')===teamId&&Object.hasOwn(conferenceNames,key)?{id:key,teamId,source:'espn-mens-basketball-scoreboard'}:null;
}
export function basketballMatchupConferences(game){
 if(game?.league!=='NCAAB'||game.sample||game.teams?.length!==2||game.teams[0].id===game.teams[1].id)return [];
 const marks=game.teams.map(team=>{const c=team.basketballConference,mark=Object.hasOwn(conferenceNames,c?.id)?conferenceNames[c.id]:null;return mark&&c.teamId===team.id&&c.source==='espn-mens-basketball-scoreboard'?{id:c.id,label:mark[0],name:mark[1],src:'/conference-marks/'+mark[2]+'.png',team}:null;});
 return marks.some(r=>!r)?[]:marks[0].id===marks[1].id?[{...marks[0],team:null}]:marks;
}

/* Match the exact promoter-verified card, not the broadcaster or one belt. */
export const BOXING_CARD_MARKS=Object.freeze({
 'pbc-391735':Object.freeze({promotionId:'pbc',name:'Premier Boxing Champions',
   sourceUrl:'https://www.premierboxingchampions.com/events/391735',src:'/boxing-marks/pbc-wordmark.svg',
   width:763.1,height:319.7}),
});
export function boxingPromotionMark(game){
 if(game?.league!=='BOXING'||game.status!=='scheduled'||game.boxingCurated!==true||!Object.hasOwn(BOXING_CARD_MARKS,game.eventId))return null;
 const mark=BOXING_CARD_MARKS[game.eventId];
 return mark.promotionId===game.boxingPromotionId&&mark.sourceUrl===game.sourceUrl?mark:null;
}

// Fantasy team artwork is limited to the providers' image CDNs, never arbitrary URLs.
export function safeFantasyTeamLogo(value, provider) {
 if(typeof value!=='string'||value.length>600)return '';
 try {
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return '';
  if(provider==='sleeper'&&u.hostname==='sleepercdn.com'&&/^\/(?:avatars\/(?:thumbs\/)?[a-f0-9]{32}|uploads\/(?:[a-f0-9]{32}|[A-Za-z0-9_-]+\.(?:png|jpe?g|gif|webp)))$/i.test(u.pathname))return u.origin+u.pathname;
  if(provider==='yahoo'&&['s.yimg.com','ct.yimg.com'].includes(u.hostname)&&/\.(?:png|jpe?g|gif|webp)$/i.test(u.pathname))return u.href;
 }catch{}
 return '';
}
