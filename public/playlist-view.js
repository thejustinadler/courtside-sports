import {formatContentTitle} from './content-title.js';
import {safeTeamLogo,safeHeadshot,safeFantasyTeamLogo} from '../lib/images.mjs';
// Typed league content never enters the game renderer or its replay trackers.
const escapeContent = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const leaderboardTitle=(item,dataset)=>{const label=item.kind==='leaders'?(dataset.title||'Stat leaders'):`${item.league==='NCAAF'?'FBS':item.league} standings`;return formatContentTitle(item.kind==='leaders'&&!new RegExp('\\b'+item.league+'\\b','i').test(label)?`${item.league} ${label}`:label);};
const contentRows = dataset => Array.isArray(dataset?.groups) ? dataset.groups.flatMap(group => Array.isArray(group.rows) ? group.rows : []) : Array.isArray(dataset?.rows) ? dataset.rows : [];
export function contentIsReady(dataset) {
  return ['ready','held'].includes(dataset?.status) && (!dataset.expiresAt || Number.isFinite(Date.parse(dataset.expiresAt)) && Date.now()<Date.parse(dataset.expiresAt)) && contentRows(dataset).length > 0;
}
export function contentFavorite(team, league, config = {}) {
  return (config.favorites || []).some(favorite => {
    const same = value => String(value ?? '').trim().toUpperCase();
    if(typeof favorite === 'string')return [team?.name,team?.code].some(value => value && same(value) === same(favorite));
    if(favorite?.league !== league || favorite?.provider !== 'espn')return false;
    if(team?.provider === 'espn')return team.id != null && String(team.id) === favorite.id;
    // Numeric team IDs belong to their provider. Cross-source favorites may use
    // an explicit league-qualified team code, never an unqualified numeric ID.
    return Boolean(team?.code && same(team.code) === same(favorite.code));
  });
}
export function contentPages(item, dataset) {
  if(!contentIsReady(dataset))return [];
  if(item.kind==='rankings'&&item.league==='NCAAF'&&item.poll==='cfp'&&dataset.poll==='cfp') {
    const rows=contentRows(dataset),pages=[];
    for(let i=0;i<rows.length;i+=5)pages.push({label:'CFP Top 25',rows:rows.slice(i,i+5),offset:i,rankField:'rank'});
    return pages;
  }
  if(dataset.kind==='rankings') {
    return (dataset.groups||[]).flatMap(group=>{
      const rows=group.rows.filter(row=>row.role==='champion'||row.rank<= (item.topCount||5)),pages=[];
      for(let i=0;i<rows.length;i+=5)pages.push({label:group.divisionName||group.title,rows:rows.slice(i,i+5),offset:i,rankField:'rank',orderNote:'Champion + ranked contenders · ties retained'});
      return pages;
    });
  }
  if(item.kind === 'leaders') {
    const rows = contentRows(dataset).slice(0,item.topCount || 5), pages=[];
    for(let i=0;i<rows.length;i+=5)pages.push({label:formatContentTitle(dataset.title || 'Stat leaders'),rows:rows.slice(i,i+5),offset:i});
    return pages;
  }
  const rows=contentRows(dataset), view=item.view || 'league', groups=new Map();
  const divisionLabel=row=>{
    const conference=String(row.conference || ''),division=String(row.division || 'Division unavailable');
    return conference&&!division.toLocaleLowerCase().includes(conference.toLocaleLowerCase())?`${conference} · ${division}`:division;
  };
  for(const row of rows) {
    const conference=String(row.conference || ''),division=String(row.division || '');
    const conferenceKey=String(row.conferenceId || conference),divisionKey=String(row.divisionId || division);
    let label='League records · source order',key=`${item.league}:league`;
    if(view==='conference'&&conference){label=conference;key=JSON.stringify([item.league,'conference',conferenceKey]);}
    else if(view==='division'&&division){
      label=divisionLabel(row);
      key=JSON.stringify([item.league,'division',conferenceKey,divisionKey]);
    }else if(view!=='league'){label='League records · grouping unavailable';key=`${item.league}:unknown-group`;}
    if(!groups.has(key))groups.set(key,{label,rows:[]});
    groups.get(key).rows.push(row);
  }
  const pages=[];
  const paginate=(label,group,rankField=null,orderNote='')=>{
    for(let i=0;i<group.length;i+=6)pages.push({label,rows:group.slice(i,i+6),offset:i,rankField,orderNote});
  };
  for(const {label,rows:group} of groups.values()){
    if(item.league==='NCAAF'){
      const divisions=new Map();
      for(const row of group){const key=row.divisionId||row.conferenceId;if(!divisions.has(key))divisions.set(key,{label:row.division?divisionLabel(row):label,rows:[]});divisions.get(key).rows.push(row);}
      for(const division of divisions.values())paginate(division.label,division.rows,null,'Conference / overall records · source order');
      continue;
    }
    if(view==='conference'){
      // A complete unique 1..N sequence is a common explicit conference order.
      // Missing, duplicate, zero or out-of-range seeds cannot establish it.
      const ranks=group.map(row=>row.conferenceRank);
      const ranked=group.every(row=>row.conference)&&ranks.every(rank=>Number.isInteger(rank)&&rank>0&&rank<=group.length)&&new Set(ranks).size===group.length;
      if(ranked){paginate(label,[...group].sort((a,b)=>a.conferenceRank-b.conferenceRank),'conferenceRank');continue;}
      const divisions=new Map();
      for(const row of group){
        const key=JSON.stringify([row.conferenceId||row.conference||'',row.divisionId||row.division||'']);
        if(!divisions.has(key))divisions.set(key,{label:divisionLabel(row),rows:[]});
        divisions.get(key).rows.push(row);
      }
      for(const division of divisions.values())paginate(division.label,division.rows,null,'Conference rank unavailable · records grouped by division');
    }else paginate(label,group,view==='division'?'rank':null,view==='league'?'No league-wide rank supplied · records retain source division order':'');
  }
  return pages;
}
export function contentTimestamp(dataset, config = {}) {
  if(dataset.snapshot){
    const stamp=Date.parse(dataset.observedAt||'');
    if(!Number.isFinite(stamp))return 'Snapshot time unavailable';
    try{return `Captured ${new Intl.DateTimeFormat('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:config.timeZone||'UTC'}).format(stamp)}`;}catch{return `Captured ${dataset.observedAt}`;}
  }
  if(dataset.throughDate)return `Through ${dataset.throughDate}`;
  const stamp=Date.parse(dataset.fetchedAt || '');
  if(!Number.isFinite(stamp))return 'Source time unavailable';
  try{return `Checked ${new Intl.DateTimeFormat('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:config.timeZone || 'UTC'}).format(stamp)}`;}
  catch{return 'Checked '+new Date(stamp).toISOString().slice(0,16).replace('T',' ')+' UTC';}
}
export function contentTeamMark(team) {
  // Match the app CSP and existing artwork policy, with a permanent text fallback.
  const logo=safeTeamLogo(team?.logo);
  return `<span class="content-team-mark${logo?' has-image':''}">${logo?`<img src="${escapeContent(logo)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span>${escapeContent(team?.code || '—')}</span></span>`;
}
export function contentFighterMark(row,{boxing=false}={}) {
  const local=typeof row?.localImage==='string'&&/^ufc:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row?.athleteId)&&[`/assets/ufc-rankings/${row.athleteId.slice(4)}.png`,`/assets/ufc-rankings/${row.athleteId.slice(4)}-profile.png`].includes(row.localImage)?row.localImage:null;
  const src=row?.boxingDirectoryPhoto;
  const boxingPhoto=null; // No third-party boxer images are bundled.
  const image=boxing?boxingPhoto:local;
  const initials=String(row?.name||'').trim().split(/\s+/).map(word=>Array.from(word)[0]||'').filter(Boolean).slice(0,2).join('')||'—';
  return `<span class="content-team-mark content-fighter-mark${image?' has-image':''}">${image?`<img src="${escapeContent(image)}"${boxingPhoto?' data-photo-credit="World Boxing Association"':''} alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span>${escapeContent(initials)}</span></span>`;
}
const rowMark=(row,dataset)=>dataset.kind==='rankings'&&['UFC','BOXING'].includes(dataset.league)?contentFighterMark(row,{boxing:dataset.league==='BOXING'}):contentTeamMark(row.team);
const rankOf=(row,dataset,fallback)=>dataset.kind==='rankings'&&['UFC','BOXING'].includes(dataset.league)?row.displayRank:row.rank??fallback;
const sourceStatus=dataset=>dataset.snapshot?(['failed','unsupported'].includes(dataset.refreshStatus)?'REFRESH UNAVAILABLE':'RANKINGS'):dataset.status==='held'?'SAFE SNAPSHOT · HELD':'SAFE SNAPSHOT';
const contentNumber=value=>value===null || value===undefined || value===''?'—':escapeContent(value);
function contentRecord(values,conference=false){return `${contentNumber(values?.[conference?'conferenceWins':'wins'])}–${contentNumber(values?.[conference?'conferenceLosses':'losses'])}`;}
function contentStat(key,value){
  if(key!=='winPercent')return contentNumber(value);
  const number=(typeof value==='number'||typeof value==='string'&&value.trim()!=='')?Number(value):NaN;
  return Number.isFinite(number)?number.toFixed(3).replace(/^0(?=\.)/,''):'—';
}
export function contentSeason(dataset){
  if(dataset.snapshot)return dataset.sourcePublishedText||'Source publication date unavailable';
  const season=dataset.season || {},label=String(season.label || season.year || 'Season unavailable'),phase=String(season.phase || '').trim();
  return phase&&!label.toLocaleLowerCase().includes(phase.toLocaleLowerCase())?`${label} · ${phase}`:label;
}
const contentColumns=league=>league==='NCAAF'?[['conferenceRecord','CONF'],['overallRecord','OVERALL']]:league==='NHL'?[['gamesPlayed','GP'],['wins','W'],['losses','L'],['overtimeLosses','OT'],['points','PTS']]:[['wins','W'],['losses','L'],['ties','T'],['winPercent','PCT']];
export function renderContentFeature(item, dataset, config = {}, pageIndex = 0, leagueMark = league=>`<span class="league-mark" role="img" aria-label="${escapeContent(league)}"><span class="league-mark-fallback">${escapeContent(league)}</span></span>`) {
  const pages=contentPages(item,dataset);if(!pages.length)return '';
  const index=((pageIndex%pages.length)+pages.length)%pages.length,page=pages[index],leaders=item.kind==='leaders';
  const title=leaders?(dataset.title || 'Stat leaders'):item.league==='NCAAF'?'FBS standings':'Standings',season=contentSeason(dataset);
  const columns=contentColumns(item.league);
  const rows=page.rows.map((row,i)=>{
    const favorite=contentFavorite(row.team,item.league,config),rank=leaders?rankOf(row,dataset,page.offset+i+1):page.rankField?row[page.rankField]:null;
    const name=leaders?row.name:row.team?.name;
    const sub=dataset.kind==='rankings'?(row.role==='champion'?'Champion':page.label):leaders?(row.team?.name || row.team?.code || 'Team unavailable'):[row.division,row.conference].filter(Boolean).join(' · ');
    return `<div class="content-row ${favorite?'content-favorite':''}"><span class="content-rank">${rank == null?'':escapeContent(rank)}</span>${rowMark(row,dataset)}<span class="content-identity"><strong>${escapeContent(name || 'Name unavailable')}</strong><small>${favorite?'<span class="content-favorite-star" aria-label="Favorite team">★</span> ':''}${escapeContent(sub)}</small></span>${leaders?`<b class="content-leader-value">${dataset.kind==='rankings'?'':contentNumber(row.displayValue ?? row.value)}</b>`:columns.map(([key])=>`<b class="content-stat">${key==='conferenceRecord'?contentRecord(row.values,true):key==='overallRecord'?contentRecord(row.values):contentStat(key,row.values?.[key])}</b>`).join('')}</div>`;
  }).join('');
  return `<div class="content-heading"><span aria-hidden="true"></span>${leagueMark(item.league)}<span class="content-status ${dataset.status==='held'?'is-held':''}">${sourceStatus(dataset)}</span></div><h1>${escapeContent(formatContentTitle(title))}</h1><div class="content-table ${leaders?'content-leaders':'content-standings'} ${item.league==='NHL'?'content-nhl':'content-nfl'}">${page.orderNote&&!(['UFC','BOXING'].includes(item.league)&&dataset.kind==='rankings')?`<p class="content-order-note">${escapeContent(page.orderNote)}</p>`:''}<div class="content-table-heading"><h2>${escapeContent(dataset.kind==='rankings'?page.label:leaders?`Top ${Math.min(item.topCount || 5,contentRows(dataset).length)}`:page.label)}</h2>${leaders?`<span>${escapeContent(dataset.kind==='rankings'?'RANK':dataset.metricKind==='rate'?'SV%':'SEASON TOTAL')}</span>`:columns.map(([,label])=>`<span>${label}</span>`).join('')}</div>${rows}</div><footer class="content-footer"><div><b>${escapeContent(dataset.source?.name || 'Source unavailable')}</b><small>${escapeContent(dataset.qualification||(['failed','unsupported'].includes(dataset.refreshStatus)?'Refresh unavailable · saved rankings retained':dataset.status==='held'?'Updates held · verified snapshot retained':''))}</small></div></footer>`;
}
export function contentTickerCards(items, datasets, config = {}) {
  const byId=new Map((datasets || []).map(dataset=>[dataset.id,dataset]));
  return items.flatMap(item=>{
    const id=item.kind==='rankings'?`rankings:${item.league}:${item.poll}`:item.kind==='standings'?`standings:${item.league}`:`leaders:${item.league}:${item.category}`,dataset=byId.get(id);
    if(!contentIsReady(dataset))return [];
    const leaders=item.kind==='leaders',rows=dataset.kind==='rankings'?contentPages(item,dataset).flatMap(page=>page.rows):contentRows(dataset).slice(0,leaders?item.topCount || 5:64);
    return rows.map((row,i)=>{
      const favorite=contentFavorite(row.team,item.league,config),record=dataset.kind==='rankings'?`Rank ${row.displayRank}`:leaders?row.displayValue ?? row.value:item.league==='NCAAF'?`${row.values?.conferenceWins ?? '—'}–${row.values?.conferenceLosses ?? '—'} CONF · ${row.values?.wins ?? '—'}–${row.values?.losses ?? '—'} OVR`:item.league==='NHL'?`${row.values?.wins ?? '—'}–${row.values?.losses ?? '—'}–${row.values?.overtimeLosses ?? '—'} · ${row.values?.points ?? '—'} PTS`:`${row.values?.wins ?? '—'}–${row.values?.losses ?? '—'}–${row.values?.ties ?? '—'}`;
      return `<article class="rail-card content-ticker-card ${favorite?'content-favorite':''}" data-game-id="${escapeContent(item.id)}:${escapeContent(row.team?.id || row.name || i)}:${i}"><span class="content-ticker-title">${escapeContent(item.league)} · ${escapeContent(formatContentTitle(dataset.title || (leaders?'Leaders':'Standings')))}${dataset.status==='held'?' · HELD':''}</span><div>${rowMark(row,dataset)}<strong>${favorite?'★ ':''}${escapeContent(leaders?row.name:row.team?.name)}</strong><b>${escapeContent(record)}</b></div><small>${escapeContent(dataset.source?.name||'Source unavailable')}</small></article>`;
    });
  }).join('');
}
// Page progress belongs to an item, so a short playlist visit does not keep
// restarting a long league table at its first teams.
export class ContentPageClock {
  constructor(){this.items=new Map();this.active=null;this.last=null;this.wasPaused=false;}
  choose(id,count,{now=Date.now(),paused=false}={}) {
    if(!id || !count){this.active=null;this.last=now;return 0;}
    if(!this.items.has(id)&&this.items.size>=48)this.items.delete(this.items.keys().next().value);
    const entry=this.items.get(id) || {page:0,elapsed:0};
    const delta=this.active===id && this.last!==null?Math.max(0,now-this.last):0;
    if(!paused && !this.wasPaused && delta<=2500){entry.elapsed+=delta;if(entry.elapsed>=10000){entry.page=(entry.page+1)%count;entry.elapsed%=10000;}}
    entry.page%=count;this.items.set(id,entry);this.active=id;this.last=now;this.wasPaused=paused;
    return entry.page;
  }
}

// Two bounded lower cards reuse the main screen's source ordering and safety
// decisions. Placement does not remove selected content from these overview cards.
// Split a group evenly across the fewest pages at the target size. Keep
// short groups together rather than creating a one- or two-row spill.
export function balancedLeaderboardPageSizes(total, cap){
 if(!Number.isInteger(total)||total<1||!Number.isInteger(cap)||cap<1)return [];
 const pages=Math.ceil(total/cap),base=Math.floor(total/pages),extra=total%pages;
 return Array.from({length:pages},(_,i)=>base+(i<extra?1:0));
}
export function compactContentPages(items, datasets, {rowsPerPage=2,readableCards=false}={}) {
  const size=Math.max(1,Math.min(6,Math.floor(rowsPerPage)||2));
  const byId=new Map((datasets || []).map(dataset=>[dataset.id,dataset]));
  const sources=(items || []).filter(item=>item.enabled&&['standings','leaders','rankings'].includes(item.kind)).map(item=>{
    const dataset=byId.get(item.kind==='rankings'?`rankings:${item.league}:${item.poll}`:item.kind==='standings'?`standings:${item.league}`:`leaders:${item.league}:${item.category}`);
    const pages=[];
    // Reuse ordering and rank provenance, then combine adjacent pages of the
    // same group before fitting this card. Never mix distinct divisions.
    const groups=[];
    for(const page of contentPages(item,dataset)) {
      const prior=groups.at(-1);
      if(prior&&prior.label===page.label&&prior.rankField===page.rankField&&prior.orderNote===page.orderNote&&prior.offset+prior.rows.length===page.offset)prior.rows.push(...page.rows);
      else groups.push({...page,rows:[...page.rows]});
    }
    for(const [sourceIndex,page] of groups.entries()) {
      const isFighter=dataset?.kind==='rankings'&&['UFC','BOXING'].includes(item.league),isPlayer=dataset?.kind==='leaders'&&item.kind==='leaders';
      const isStandings=item.kind==='standings';
      const layout=isFighter?'fighters':isPlayer?'players':isStandings?'standings':'table';
      const n=page.rows.length;
      const cap=readableCards&&(isFighter||isPlayer||isStandings)?Math.min(size,n===5?5:4):size;
      const counts=readableCards?balancedLeaderboardPageSizes(n,cap):
       Array.from({length:Math.ceil(n/cap)},(_,i)=>Math.min(cap,n-i*cap));
      let offset=0;
      counts.forEach((count,index)=>{
        pages.push({key:`${item.id}:${sourceIndex}:${offset}`,item,dataset,...page,
          rows:page.rows.slice(offset,offset+count),offset:page.offset+offset,
          ...(readableCards?{layout,groupPage:index+1,groupTotal:counts.length}:{})});
        offset+=count;
      });
    }
    return pages.map((page,index)=>({...page,index,total:pages.length}));
  });
  // Combat divisions form an uninterrupted block at the first selected
  // source for their sport. Keep source/division order, keys and per-source progress intact.
  // Other sources still alternate pages, without losing any configured content.
  const rankingSport=pages=>pages[0]?.dataset.kind==='rankings'&&['UFC','BOXING'].includes(pages[0]?.item.league)?pages[0].item.league:null;
  const result=[],count=Math.max(0,...sources.map(pages=>pages.length)),emittedSports=new Set();
  for(let index=0;index<count;index++)for(const pages of sources){
    const sport=rankingSport(pages);
    if(sport){
      if(!emittedSports.has(sport)){for(const source of sources)if(rankingSport(source)===sport)result.push(...source);emittedSports.add(sport);}
    }else if(pages[index])result.push(pages[index]);
  }
  return result;
}
const athletePhotoPaths={NFL:'nfl',NHL:'nhl',NCAAF:'college-football',NBA:'nba',NCAAB:'mens-college-basketball'};
function leaderboardPlayerMark(row,league){
  const path=Object.hasOwn(athletePhotoPaths,league)?athletePhotoPaths[league]:null;
  const id=String(row?.athleteId??'');
  // The source-bound athlete ID and sport are the only inputs to the official
  // ESPN player-image address. Missing coverage falls back to the team logo.
  const photo=safeHeadshot(row?.image)||(path&&/^\d{1,12}$/.test(id)?safeHeadshot(`https://a.espncdn.com/i/headshots/${path}/players/full/${id}.png`):null);
  if(!photo)return contentTeamMark(row.team);
  const logo=safeTeamLogo(row.team?.logo);
  const text=String(row.team?.code??'').trim()||String(row.name??'').split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]??'').join('')||'—';
  return `<span class="content-team-mark content-player-mark has-image"><span>${escapeContent(text)}</span><img class="leaderboard-player-photo" src="${escapeContent(photo)}" alt="" referrerpolicy="no-referrer" decoding="async">${logo?`<img class="leaderboard-team-badge" src="${escapeContent(logo)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}</span>`;
}
function readableValue(row){
  const raw=row.displayValue??row.value;
  if(!/^\d{1,12}$/.test(String(raw??'')))return contentNumber(raw);
  return new Intl.NumberFormat('en-US').format(Number(raw));
}
export function renderCompactContentCard(page, config={}) {
  if(!page)return '<article class="league-card league-card-empty"><h4>All Available Updates Shown</h4><p>Additional selected standings and leaders appear here when a safe snapshot is available.</p></article>';
  const layout=['fighters','players','standings','table'].includes(page.layout)?page.layout:null;
  const pageCounter=layout&&page.groupTotal>1?`<span class="leaderboard-page-count" aria-label="Page ${page.groupPage} of ${page.groupTotal}">${page.groupPage}/${page.groupTotal}</span>`:'';
  const layoutAttr=layout?` data-leaderboard-layout="${layout}" data-row-count="${page.rows.length}"`:'';
  if(page.item.kind==='rankings'&&page.dataset.poll==='cfp'){
    const rows=page.rows.map(row=>`<div class="league-card-row${contentFavorite(row.team,'NCAAF',config)?' content-favorite':''}"><span class="league-card-rank">${escapeContent(row.rank)}</span>${contentTeamMark(row.team)}<span class="league-card-name"><strong>${contentFavorite(row.team,'NCAAF',config)?'★ ':''}${escapeContent(row.team?.name||'School unavailable')}</strong></span><b>${contentRecord(row.values)}</b></div>`).join('');
    return `<article class="league-card${page.rows.length>5?' has-six-rows':''}" data-content-page="${escapeContent(page.key)}" data-content-league="NCAAF"${layoutAttr}><header><h4>CFP Top 25</h4>${pageCounter}</header><div class="league-card-rows">${rows}</div></article>`;
  }
  const {item,dataset}=page,leaders=item.kind==='leaders';
  const soloLeader=leaders&&dataset.kind==='leaders'&&page.offset===0&&contentRows(dataset).filter(r=>String(r.rank)==='1').length===1;
  const rows=page.rows.map((row,i)=>{
    const favorite=contentFavorite(row.team,item.league,config),rank=leaders?rankOf(row,dataset,page.offset+i+1):page.rankField?row[page.rankField]:null;
    const value=dataset.kind==='rankings'?'':leaders?(layout==='players'?readableValue(row):contentNumber(row.displayValue??row.value)):item.league==='NCAAF'?`${contentRecord(row.values,true)} <small>CONF · ${contentRecord(row.values)} OVR</small>`:item.league==='NHL'?`${contentNumber(row.values?.wins)}–${contentNumber(row.values?.losses)}–${contentNumber(row.values?.overtimeLosses)} <small>${contentNumber(row.values?.points)} PTS</small>`:`${contentNumber(row.values?.wins)}–${contentNumber(row.values?.losses)}–${contentNumber(row.values?.ties)}`;
    const hero=soloLeader&&i===0&&String(row.rank)==='1'&&value!=='—';
    const champion=layout==='fighters'&&row.role==='champion';
    const art=layout==='players'?leaderboardPlayerMark(row,item.league):rowMark(row,dataset);
    return `<div class="league-card-row${favorite?' content-favorite':''}${hero?' league-card-leader':''}${champion?' league-card-champion':''}"><span class="league-card-rank">${rank==null?'':escapeContent(rank)}</span>${art}<span class="league-card-name"><strong>${favorite?'★ ':''}${escapeContent(leaders?row.name:row.team?.name || 'Team unavailable')}</strong>${item.league==='BOXING'?(champion||row.record||row.nationality?`<small>${escapeContent([champion?'Champion':null,row.record,row.nationality].filter(Boolean).join(' · '))}</small>`:''):champion?'<small>Champion</small>':leaders&&dataset.kind!=='rankings'?`<small>${escapeContent(row.team?.code || row.team?.name || 'Team unavailable')}</small>`:''}</span>${layout==='fighters'?'':`<b>${value}</b>`}</div>`;
  }).join('');
  const note=['failed','unsupported'].includes(dataset.refreshStatus)?'Refresh unavailable':dataset.status==='held'?'Held snapshot':'';
  const title=layout==='fighters'||item.league==='BOXING'?`${item.league==='BOXING'?'Boxing':'UFC'} ${page.label}`:leaderboardTitle(item,dataset);
  const subtitle=layout==='fighters'||item.league==='BOXING'?(item.league==='BOXING'?'TBRB Men’s Rankings':item.category==='rankingsMeta'?'Meta rankings':'Media rankings'):
    dataset.kind==='rankings'?page.label:leaders?`Top ${item.topCount||5} · ${dataset.scopeLabel||'Season total'}`:page.label;
  return `<article class="league-card${page.rows.length>5?' has-six-rows':''}" data-content-page="${escapeContent(page.key)}" data-content-league="${escapeContent(item.league)}"${layoutAttr}><header><h4>${escapeContent(title)}</h4>${pageCounter}<p>${escapeContent(subtitle)}${note?escapeContent(' · '+note):''}</p>${dataset.qualification?`<p class="league-card-qualification">${escapeContent(dataset.qualification)}</p>`:''}</header>${page.orderNote&&!(['UFC','BOXING'].includes(item.league)&&dataset.kind==='rankings')?`<p class="league-card-order">${escapeContent(page.orderNote)}</p>`:''}<div class="league-card-rows">${rows}</div></article>`;
}
export class LeagueCardClock {
  constructor(){this.slots=[{key:null,elapsed:0},{key:null,elapsed:0}];this.last=null;this.wasPaused=false;this.started=false;this.duration=12000;}
  choose(pages,{now=Date.now(),paused=false,seconds=12}={}) {
    const duration=Math.max(5000,Math.min(120000,(Number(seconds)||12)*1000));this.duration=duration;
    const delta=this.last===null?0:Math.max(0,now-this.last);this.last=now;
    if(!pages.length){this.slots.forEach(slot=>{slot.key=null;slot.elapsed=0;});this.started=false;this.wasPaused=paused;return [null,null];}
    const keys=pages.map(page=>page.key);
    for(const [index,slot] of this.slots.entries()) {
      if(!keys.includes(slot.key)||index===1&&slot.key===this.slots[0].key){
        slot.key=keys.find(key=>key!==this.slots[1-index].key)||null;slot.elapsed=0;
      }
    }
    if(!this.started){this.slots[1].elapsed=duration/2;this.started=true;}
    // Do not fast-forward unread cards after sleep or a background tab. Ordinary
    // slow render frames still advance; reduced motion is handled by CSS only.
    if(!paused&&!this.wasPaused&&delta<=5000&&pages.length>2){
      for(const [index,slot] of this.slots.entries()){
        slot.elapsed+=delta;
        if(slot.elapsed>=duration){
          const current=keys.indexOf(slot.key);
          for(let step=1;step<=keys.length;step++){
            const next=keys[(current+step)%keys.length];
            if(next!==this.slots[1-index].key){slot.key=next;break;}
          }
          slot.elapsed%=duration;
        }
      }
    }
    this.wasPaused=paused;
    return this.slots.map(slot=>pages.find(page=>page.key===slot.key)||null);
  }
  move(pages,step=1){
    if(pages.length<3)return;
    const keys=pages.map(page=>page.key);
    for(const [index,slot] of this.slots.entries()){
      const current=keys.indexOf(slot.key);
      for(let offset=1;offset<=keys.length;offset++){
        const candidate=keys[((current+(step<0?-offset:offset))%keys.length+keys.length)%keys.length];
        if(candidate!==this.slots[1-index].key){slot.key=candidate;break;}
      }
      slot.elapsed=index===1?this.duration/2:0;
    }
  }
}

// Each stats card owns its source list and clock. The catalog is shared only
// for source identity/options; one card never consumes another card's turn.
export function statsCardPages(card, config={}, datasets=[], options={}) {
  const ids=Array.isArray(card?.itemIds)?card.itemIds:[];
  const selected=card?.mode==='fixed'?ids.slice(0,1):ids;
  const catalog=new Map((config.tvPlaylist?.items || []).map(item=>[item.id,item]));
  const items=[...new Set(selected)].map(id=>catalog.get(id)).filter(item=>item&&item.enabled&&['standings','leaders','rankings'].includes(item.kind));
  return compactContentPages(items,datasets,options);
}
export function renderEmptyStatsCard(card, config={}) {
  const label=card?.id==='right'?'Right Leaderboard Card':'Left Leaderboard Card';
  const chosen=Array.isArray(card?.itemIds)&&card.itemIds.length>0;
  const selected=(config.tvPlaylist?.items||[]).filter(i=>(card?.itemIds||[]).includes(i.id));
  if(selected.length===1&&selected[0].kind==='rankings'&&selected[0].poll==='cfp')return '<article class="league-card league-card-empty"><h4>CFP Top 25</h4><p>CFP rankings unavailable.</p></article>';
  return `<article class="league-card league-card-empty"><h4>${formatContentTitle(label)}</h4><p>${chosen?'Waiting for verified standings or stat leaders from the source.':'Choose standings or stat leaders in Leaderboard on the controller.'}</p></article>`;
}
// Pair each configured page exactly once per sport. Honor its saved slot
// when both slots have pages, and fill spare space with another page of the
// same sport. The selection and order saved on the remote never change.
export function leaderboardSportFrames(config,datasets,options={}){
 const bySport=new Map(),seen=new Set(),configured=new Map(),ownPages=[[],[]];
 for(const [index,id] of ['left','right'].entries()){
  const card=config.statsCards?.cards?.find(row=>row.id===id);
  const catalog=new Map((config.tvPlaylist?.items||[]).map(item=>[item.id,item]));
  const ids=card?.mode==='fixed'?card?.itemIds?.slice(0,1):card?.itemIds;
  for(const id of ids??[]){
   const item=catalog.get(id);
   if(!item?.enabled)continue;
   if(!configured.has(item.league))configured.set(item.league,new Set());
   configured.get(item.league).add(index);
  }
  ownPages[index]=statsCardPages(card,config,datasets,options);
  for(const page of ownPages[index]){
   if(seen.has(page.key))continue;seen.add(page.key);
   const sport=page.item.league;
   if(!bySport.has(sport))bySport.set(sport,[[],[]]);
   bySport.get(sport)[index].push({page,preferred:card});
  }
 }
 const frames=[];
 for(const [sport,arrays] of bySport){
  const [left,right]=arrays.map(rows=>[...rows]),sides=configured.get(sport);
  const onlySide=sides?.size===1?[...sides][0]:null;
  // A sport explicitly assigned to just one side retains that side. Use a
  // fallback page from another sport. A one-sided combat rankings block can rotate
  // the other card independently, using only that card’s selected pages.
  const others=[...bySport].filter(([league])=>league!==sport).map(([,sides])=>sides);
  const filler=onlySide===null?null:others.find(sides=>sides[1-onlySide].length)?.[1-onlySide][0]??others[0]?.flat()[0]??null;
  const companionSide=onlySide===null?null:1-onlySide;
  const companionPages=['UFC','BOXING'].includes(sport)&&companionSide!==null?
   [...bySport.keys()].filter(league=>league!==sport).flatMap(league=>
    ownPages[companionSide].filter(page=>page.item.league===league)):[];
  const companion=companionPages.length?{side:companionSide,pages:companionPages,card:config.statsCards.cards.find(card=>card.id===(companionSide?'right':'left'))}:null;
  while(left.length||right.length){
   const pair=[left.shift()??null,right.shift()??null];
   if(!filler){
    if(!pair[0]&&right.length){pair[0]=pair[1];pair[1]=right.shift();}
    if(!pair[1]&&left.length)pair[1]=left.shift();
   }
   const participants=[...new Set(pair.filter(Boolean).map(row=>row.preferred))];
   const keys=pair.map(row=>row?.page.key??null);
   if(filler&&!pair[1-onlySide])pair[1-onlySide]=filler;
   // Odd tails also occur when the same sport is configured on both cards.
   // Pair the last primary page with a safe other-sport page, preferably
   // from the vacant card. This is a companion, not another sport turn.
   if(options.keepLeaderboardPair&&pair.filter(Boolean).length===1){
    const vacant=pair[0]?1:0;
    pair[vacant]=others.find(sides=>sides[vacant].length)?.[vacant][0]??others[0]?.flat()[0]??null;
   }
   const pages=pair.map(row=>row?.page??null);
   const duration=Math.max(...participants.map(card=>Math.max(6,Math.min(60,Number(card?.seconds)||12))))*1000;
   frames.push({sport,pages,companion,key:JSON.stringify([sport,...keys]),duration,paused:participants.some(card=>card?.paused)});
  }
 }
 return frames;
}
export class StatsCardClock {
  constructor({groupSports=false,readableCards=false,keepLeaderboardPair=false}={}){
    this.groupSports=groupSports;this.readableCards=readableCards;this.keepLeaderboardPair=keepLeaderboardPair;
    this.group={key:null,sport:null,elapsed:0,last:null,wasPaused:false};
    this.companion={side:null,key:null,elapsed:0,wasPaused:false};
    this.slots=new Map(['left','right'].map(id=>[id,{key:null,elapsed:0,last:null,wasPaused:false,pages:[],signature:null}]));
  }
  chooseSportBlocks(config,datasets,{now,paused,rowsPerPage}){
    const group=this.group,previous=group.last;group.last=now;
    if(!config.statsCards?.enabled){group.key=null;group.sport=null;group.elapsed=0;group.wasPaused=false;this.companion.side=null;return [null,null];}
    const frames=leaderboardSportFrames(config,datasets,{rowsPerPage,readableCards:this.readableCards,keepLeaderboardPair:this.keepLeaderboardPair});
    if(!frames.length){group.key=null;group.sport=null;group.elapsed=0;group.wasPaused=false;this.companion.side=null;return [null,null];}
    let index=frames.findIndex(frame=>frame.key===group.key);
    const delta=previous===null?0:Math.max(0,now-previous);
    if(index<0){
      index=Math.max(0,frames.findIndex(frame=>frame.sport===group.sport));
      group.elapsed=0;
    }else if(!paused&&!group.wasPaused&&!frames[index].paused&&delta<=5000){
      group.elapsed+=delta;
      if(group.elapsed>=frames[index].duration){index=(index+1)%frames.length;group.elapsed=0;}
    }
    const current=frames[index];
    group.key=current.key;group.sport=current.sport;group.wasPaused=Boolean(paused||current.paused);
    const mode=current.companion, slot=this.companion;
    if(!mode){slot.side=null;return current.pages;}
    const stopped=Boolean(paused||mode.card?.paused);
    const duration=Math.max(6,Math.min(60,Number(mode.card?.seconds)||12))*1000;
    const active=slot.side===mode.side?mode.pages.findIndex(page=>page.key===slot.key):-1;
    let next=active;
    if(active<0){next=0;slot.elapsed=0;}
    else if(!stopped&&!slot.wasPaused&&delta<=5000){
      slot.elapsed+=delta;
      if(slot.elapsed>=duration){next=(active+1)%mode.pages.length;slot.elapsed%=duration;}
    }
    slot.side=mode.side;slot.key=mode.pages[next].key;slot.wasPaused=stopped;
    return current.pages.map((page,i)=>i===mode.side?mode.pages[next]:page);
  }
  choose(config={}, datasets=[], {now=Date.now(),paused=false,rowsPerPage=4}={}) {
    if(!Number.isFinite(now))throw new Error('Invalid stats card clock.');
    if(this.groupSports)return this.chooseSportBlocks(config,datasets,{now,paused,rowsPerPage});
    const settings=config.statsCards;
    return ['left','right'].map(id=>{
      const slot=this.slots.get(id),card=settings?.cards?.find(card=>card.id===id);
      const stopped=Boolean(paused||card?.paused||!settings?.enabled);
      const delta=slot.last===null?0:Math.max(0,now-slot.last);
      slot.last=now;
      const pages=settings?.enabled&&card?statsCardPages(card,config,datasets,{rowsPerPage}):[];
      const signature=JSON.stringify([card?.mode,card?.itemIds]);
      const duration=Math.max(6000,Math.min(60000,(Number(card?.seconds)||12)*1000));
      if(signature!==slot.signature){slot.elapsed=0;slot.signature=signature;}
      slot.pages=pages;
      // Never retain rendered rows after the source safety gate removes them.
      if(!pages.length){slot.wasPaused=stopped;slot.elapsed=0;slot.key=null;return null;}
      let index=pages.findIndex(page=>page.key===slot.key);
      if(index<0){index=0;slot.key=pages[0].key;slot.elapsed=0;}
      else if(!stopped&&!slot.wasPaused&&delta<=5000){
        slot.elapsed+=delta;
        if(slot.elapsed>=duration){index=(index+1)%pages.length;slot.key=pages[index].key;slot.elapsed%=duration;}
      }
      slot.wasPaused=stopped;
      return pages[index];
    });
  }
  move(step=1,cardId=null){
    for(const [id,slot] of this.slots){
      if(cardId!==null&&id!==cardId||!slot.pages.length)continue;
      const index=slot.pages.findIndex(page=>page.key===slot.key),direction=step<0?-1:1;
      slot.key=slot.pages[(Math.max(0,index)+direction+slot.pages.length)%slot.pages.length].key;
      slot.elapsed=0;
    }
  }
}

const fantasyOrder=['yahoo','sleeper'];
export function chooseFantasyMatchup(items,now=Date.now()){
 const ordered=fantasyOrder.map(provider=>(Array.isArray(items)?items:[]).find(x=>x?.provider===provider)).filter(Boolean);
 const cards=ordered.filter(x=>['ready','stale'].includes(x.status)&&x.sides?.length===2);
 if(!cards.length)return {item:null,waiting:ordered.some(x=>x.status==='loading'),offline:ordered.some(x=>x.status==='unavailable')};
 const index=Math.floor(now/30000)%cards.length;return {item:cards[index],index,total:cards.length};
}
const fantasyNum=n=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
const fantasyStatus=(p,config)=>{
 if(p.gameStatus==='inprogress')return 'Live';
 if(p.gameStatus==='final')return 'Final';
 if(p.gameStatus==='bye')return 'Bye';
 if(p.gameStatus==='out')return 'Out';
 if(p.gameStatus==='scheduled'&&Number.isFinite(Date.parse(p.startsAt)))try{
  return new Intl.DateTimeFormat('en-US',{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:config.timeZone}).format(new Date(p.startsAt)).replace(',','');
 }catch{}
 return p.gameStatus==='scheduled'?'TBD':'—';
};
// Match repeated slots by occurrence (WR1 vs WR1), not by provider row order.
export function pairFantasyStarters(sides){
 const ordered=sides.map(side=>{
  const counts=new Map();
  return new Map(side.players.map(p=>{
   const count=1+(counts.get(p.slot)||0);counts.set(p.slot,count);
   return [p.slot+':'+count,p];
  }));
 });
 const keys=[...new Set(ordered.flatMap(m=>[...m.keys()]))];
 const max=Math.max(...ordered.map(m=>m.size));
 return keys.length<=Math.min(20,max+3)?keys.map(k=>ordered.map(m=>m.get(k))):
  Array.from({length:max},(_,i)=>sides.map(side=>side.players[i]));
}
export function renderFantasyMatchup(pick,games,config={}){
 const item=pick?.item,esc=escapeContent;
 if(!item)return '<section class="fantasy-board fantasy-empty"><header><strong>Fantasy Matchups</strong></header><p>'+(pick?.waiting?'Syncing fantasy scores…':pick?.offline?'Fantasy data is temporarily unavailable.':'Connect a Yahoo or Sleeper league in Settings.')+'</p></section>';
 const provider=item.provider==='yahoo'?'Yahoo':'Sleeper',pairs=pairFantasyStarters(item.sides),n=Math.max(1,pairs.length),density=n>14?' fantasy-dense':n>11?' fantasy-compact':'';
 const identity=side=>{
  const logo=safeFantasyTeamLogo(side.logo,item.provider);
  const initials=side.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
  return '<div class="fantasy-identity"><span class="fantasy-logo"><span aria-hidden="true">'+esc(initials)+'</span>'+(logo?'<img alt="" src="'+esc(logo)+'" referrerpolicy="no-referrer">':'')+'</span><strong>'+esc(side.name)+'</strong></div>';
 };
 const total=side=>{
  const value=fantasyNum(side.points);
  return '<div class="fantasy-total'+(value.length>5?' fantasy-total-wide':'')+'"><strong>'+value+'</strong></div>';
 };
 const player=p=>{
  if(!p)return '<div class="fantasy-player fantasy-no-player"><span class="fantasy-player-name">—</span></div>';
  const status=fantasyStatus(p,config);
  const pregame=['scheduled','bye','out'].includes(p.gameStatus);
  const hidePoints=pregame&&(!Number.isFinite(p.points)||p.points===0);
  const shade=p.gameStatus==='inprogress'?' live':p.gameStatus==='final'&&Number.isFinite(p.points)&&p.points!==0?' scored':'';
  return '<div class="fantasy-player'+shade+'"><span class="fantasy-player-name"><b>'+esc(p.name)+'</b>'+(p.nfl?'<small>'+esc(p.nfl)+'</small>':'')+'</span><span class="fantasy-player-values">'+(status==='—'?'':'<span class="fantasy-player-status">'+esc(status)+'</span>')+(hidePoints?'':'<strong>'+fantasyNum(p.points)+'</strong>')+'</span></div>';
 };
 const slot=s=>'<span class="fantasy-slot" data-slot="'+esc(s)+'">'+esc(s)+'</span>';
 const rows=pairs.map(([left,right])=>'<div class="fantasy-row">'+player(left)+'<div class="fantasy-position">'+
  (left&&right&&left.slot!==right.slot?slot(left.slot)+slot(right.slot):slot(left?.slot||right?.slot||'—'))+'</div>'+player(right)+'</div>').join('');
 const [us,them]=item.sides,final=item.sides.every(side=>side.projectionStatus==='final');
 const validScores=item.sides.every(side=>Number.isFinite(side.points));
 const lead=validScores?Math.round(Number(fantasyNum(us.points))*100)-Math.round(Number(fantasyNum(them.points))*100):0;
 const leader=lead>0?us:them;
 const result=validScores?(lead===0?'Tied':esc(leader.name)+' +'+fantasyNum(Math.abs(lead)/100)):'Awaiting scores';
 const hasProjection=!final&&item.sides.some(side=>Number.isFinite(side.projection));
 const projection=hasProjection?'<div class="fantasy-projection"><strong>'+fantasyNum(us.projection)+'</strong><span>Projected finish'+(item.provider==='sleeper'?' · Estimate':'')+'</span><strong>'+fantasyNum(them.projection)+'</strong></div>':'<div class="fantasy-projection fantasy-projection-muted"><span>'+(final?'Matchup complete':item.sides.some(side=>side.projectionStatus==='live')?'Estimate paused during live games':'Projection unavailable')+'</span></div>';
 const label=provider+' fantasy matchup, week '+esc(item.week)+(item.status==='stale'?', showing cached scores':'');
 const attribution=item.provider==='yahoo'?'<small class="fantasy-attribution">Fantasy data provided by Yahoo Fantasy</small>':'';
 return '<section class="fantasy-board fantasy-'+provider.toLowerCase()+density+'" style="--rows:'+n+'" aria-label="'+label+'"><div class="fantasy-pair">'+identity(us)+total(us)+'<span class="fantasy-lead'+(lead?' has-leader':'')+'"><small>'+(final?'Final score':'Current score')+'</small><b>'+result+'</b>'+attribution+'</span>'+total(them)+identity(them)+'</div>'+projection+'<div class="fantasy-rows">'+rows+'</div></section>';
}
