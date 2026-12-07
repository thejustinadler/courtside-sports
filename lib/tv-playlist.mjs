// Typed TV content never enters the game's selection pool. A games slot uses
// the existing manual / Red Zone / favorites source without changing its picks.
export const MAX_PLAYLIST_ITEMS=24;
export const CONTENT_LEAGUES=Object.freeze(['NFL','NHL','NCAAF','UFC','NBA','NCAAB','BOXING']);
export const LEADER_CATEGORIES=Object.freeze({
  NFL:Object.freeze(['passingYards','rushingYards','receivingYards']),
  NHL:Object.freeze(['points','goals','assists','savePct']),
  NCAAF:Object.freeze(['passingYards','rushingYards','receivingYards']),
  NBA:Object.freeze(['pointsPerGame','reboundsPerGame','assistsPerGame']),
  NCAAB:Object.freeze(['pointsPerGame','reboundsPerGame','assistsPerGame']),
  UFC:Object.freeze(['rankingsMedia','rankingsMeta']),BOXING:Object.freeze(['rankingsTbrb'])
});
export const tvPlaylistDefaults=Object.freeze({
  enabled:false,
  items:Object.freeze([Object.freeze({id:'games',kind:'games',enabled:true,placement:'featured',durationSeconds:30})]),
  paused:false,tickerSpeed:28,tickerPaused:false,cardSeconds:12,
  control:Object.freeze({revision:0,action:'none',itemId:''})
});
export const defaults=tvPlaylistDefaults;
const object=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const id=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(value);
const exactKeys=(value,keys,message)=>{if(Object.keys(value).some(key=>!keys.includes(key)))throw new Error(message);};
const flag=(value,message)=>{if(typeof value!=='boolean')throw new Error(message);};
export function sanitizeTVPlaylist(value=tvPlaylistDefaults){
  if(!object(value))throw new Error('TV Playlist settings must be an object.');
  exactKeys(value,Object.keys(tvPlaylistDefaults),'Unknown TV Playlist setting.');
  const result={...tvPlaylistDefaults,...value};
  for(const key of ['enabled','paused','tickerPaused'])flag(result[key],'Invalid TV Playlist toggle.');
  if(!Number.isInteger(result.tickerSpeed)||result.tickerSpeed<10||result.tickerSpeed>80)throw new Error('Ticker speed must be 10–80 pixels per second.');
  if(!Number.isInteger(result.cardSeconds)||result.cardSeconds<6||result.cardSeconds>60)throw new Error('League card duration must be 6–60 seconds.');
  if(!Array.isArray(result.items)||result.items.length>MAX_PLAYLIST_ITEMS)throw new Error('Choose up to 24 TV Playlist items.');
  const seen=new Set();let games=0;
  result.items=result.items.map(input=>{
    if(!object(input)||!id(input.id)||seen.has(input.id))throw new Error('Every TV Playlist item needs a unique valid ID.');
    seen.add(input.id);
    if(!['games','standings','leaders','rankings'].includes(input.kind))throw new Error('Choose Games, Standings or Stat Leaders content.');
    const allowed=['id','kind','enabled','placement','durationSeconds',...(input.kind==='standings'?['league','view']:input.kind==='leaders'?['league','category','topCount']:input.kind==='rankings'?['league','poll']:[])];
    exactKeys(input,allowed,'Unknown TV Playlist item setting.');
    const item={enabled:true,placement:'featured',durationSeconds:30,...input};
    flag(item.enabled,'Invalid TV Playlist item toggle.');
    if(!['featured','ticker','both'].includes(item.placement))throw new Error('Choose Featured, Ticker or Both.');
    if(!Number.isInteger(item.durationSeconds)||item.durationSeconds<10||item.durationSeconds>120)throw new Error('TV Playlist duration must be 10–120 seconds.');
    if(item.kind==='games'){
      if(++games>1)throw new Error('Use one Games source in the TV Playlist.');
      if(item.placement!=='featured')throw new Error('Games use the featured canvas.');
    }else{
      if(!CONTENT_LEAGUES.includes(item.league))throw new Error('Choose a supported sport for this leaderboard.');
      if(item.kind==='rankings'){
        if(item.league!=='NCAAF'||item.poll!=='cfp'||item.placement!=='ticker')throw new Error('CFP Top 25 is a selectable NCAAF Stats Card source.');
      }else if(item.kind==='standings'){
        if(['UFC','BOXING'].includes(item.league))throw new Error('Combat sports use divisional rankings, not team standings.');
        if(item.view===undefined)item.view=item.league==='NCAAF'?'conference':'league';
        if(item.league==='NCAAF'&&item.view!=='conference')throw new Error('FBS standings use Conference view.');
        if(!['league','conference','division'].includes(item.view))throw new Error('Choose League, Conference or Division standings.');
      }else{
        if(!LEADER_CATEGORIES[item.league].includes(item.category))throw new Error('Choose a supported Stat Leaders category for this league.');
        if(item.topCount===undefined)item.topCount=5;
        if(![3,5,10].includes(item.topCount))throw new Error('Show the top 3, 5 or 10 leaders.');
      }
    }
    return item;
  });
  if(!object(result.control))throw new Error('Invalid TV Playlist control.');
  exactKeys(result.control,['revision','action','itemId'],'Unknown TV Playlist control setting.');
  result.control={...tvPlaylistDefaults.control,...result.control};
  const control=result.control;
  if(!Number.isSafeInteger(control.revision)||control.revision<0||!['none','show','next'].includes(control.action)||typeof control.itemId!=='string'||control.itemId.length>80)throw new Error('Invalid TV Playlist control.');
  if(control.action==='show'&&(!id(control.itemId)||!result.items.some(item=>item.id===control.itemId&&item.enabled&&item.placement!=='ticker')))throw new Error('Show now requires an enabled featured item.');
  if(control.action!=='show'&&control.itemId!=='')throw new Error('Only Show now accepts a TV Playlist item.');
  return result;
}
export function datasetId(item){
  if(item?.kind==='rankings'&&item.league==='NCAAF'&&item.poll==='cfp')return 'rankings:NCAAF:cfp';
  if(item?.kind==='standings'&&CONTENT_LEAGUES.includes(item.league)&&!['UFC','BOXING'].includes(item.league))return `standings:${item.league}`;
  if(item?.kind==='leaders'&&CONTENT_LEAGUES.includes(item.league)&&LEADER_CATEGORIES[item.league].includes(item.category))return `leaders:${item.league}:${item.category}`;
  return null;
}
export function datasetHasRows(dataset){
  if(!dataset||!['ready','held'].includes(dataset.status)||dataset.expiresAt&&(!Number.isFinite(Date.parse(dataset.expiresAt))||Date.now()>=Date.parse(dataset.expiresAt)))return false;
  return Boolean((Array.isArray(dataset.rows)&&dataset.rows.length)||(Array.isArray(dataset.groups)&&dataset.groups.some(group=>Array.isArray(group?.rows)&&group.rows.length)));
}
export function availablePlaylistItems(config,datasets=[],{placement='featured',gameAvailable=true}={}){
  const playlist=config?.tvPlaylist||config;
  if(!playlist?.enabled)return [];
  const rows=Array.isArray(datasets)?datasets:Array.isArray(datasets?.datasets)?datasets.datasets:[];
  const byId=new Map(rows.filter(dataset=>dataset&&typeof dataset.id==='string').map(dataset=>[dataset.id,dataset]));
  return (Array.isArray(playlist.items)?playlist.items:[]).filter(item=>item.enabled&&(placement==='cards'?item.kind!=='games':item.placement===placement||item.placement==='both')).flatMap(item=>{
    if(item.kind==='games')return gameAvailable&&placement==='featured'?[{item}]:[];
    const dataset=byId.get(datasetId(item));
    return datasetHasRows(dataset)?[{item,dataset}]:[];
  });
}
const gamesItem=()=>({id:'games',kind:'games',enabled:true,placement:'featured',durationSeconds:30});
const standingsItem=league=>({id:`standings-${league.toLowerCase()}`,kind:'standings',league,view:'division',enabled:true,placement:'featured',durationSeconds:30});
const leadersItem=(league,category)=>({id:`leaders-${league.toLowerCase()}-${category}`,kind:'leaders',league,category,topCount:5,enabled:true,placement:'featured',durationSeconds:30});
export function playlistPreset(name,existing=tvPlaylistDefaults){
  const key=String(name).toLowerCase().replace(/[^a-z]/g,'');
  let items;
  if(key==='gamenight')items=[gamesItem(),standingsItem('NFL'),standingsItem('NHL'),leadersItem('NHL','points')];
  else if(key==='nflsunday')items=[gamesItem(),standingsItem('NFL'),leadersItem('NFL','passingYards'),leadersItem('NFL','rushingYards'),leadersItem('NFL','receivingYards')];
  else if(key==='hockeynight')items=[gamesItem(),standingsItem('NHL'),leadersItem('NHL','points'),leadersItem('NHL','goals'),leadersItem('NHL','assists')];
  else throw new Error('Choose Game Night, NFL Sunday or Hockey Night.');
  const current=existing?.tvPlaylist||existing;
  return sanitizeTVPlaylist({...current,enabled:true,paused:false,items,control:{revision:current?.control?.revision||0,action:'none',itemId:''}});
}
export class PlaylistRotation {
  constructor(){this.current=null;this.since=0;this.lastNow=null;this.wasPaused=false;this.controlRevision=null;this.pendingControl=null;}
  choose(config,datasets,{now=Date.now(),blocked=false,paused=false,gameAvailable=true}={}){
    if(!Number.isFinite(now))throw new Error('Invalid playlist clock.');
    const playlist=config?.tvPlaylist||config;
    if(!playlist?.enabled){this.current=null;this.since=now;this.lastNow=now;this.wasPaused=false;this.controlRevision=null;this.pendingControl=null;return null;}
    const pool=availablePlaylistItems(playlist,datasets,{gameAvailable});
    const current=pool.find(entry=>entry.item.id===this.current);
    const interrupted=paused||playlist.paused;
    // A stopped/hidden TV never accumulates expired turns. Preserve the
    // remaining dwell rather than restarting it on each data refresh.
    if(this.lastNow!==null&&(interrupted||this.wasPaused))this.since+=Math.max(0,now-this.lastNow);
    if(this.lastNow!==null&&now<this.lastNow)this.since=now;
    this.lastNow=now;this.wasPaused=interrupted;
    const control=playlist.control||tvPlaylistDefaults.control;
    if(this.controlRevision===null){
      this.controlRevision=control.revision;
      if(control.action==='show')this.pendingControl=control;
    }else if(control.revision>this.controlRevision){
      this.controlRevision=control.revision;
      this.pendingControl=control.action==='none'?null:control;
    }
    if(!pool.length){this.current=null;this.since=now;return null;}
    let next=current;
    if(!current)next=pool[0];
    if(!blocked&&this.pendingControl){
      const command=this.pendingControl;this.pendingControl=null;
      if(command.action==='show')next=pool.find(entry=>entry.item.id===command.itemId)||next;
      else if(command.action==='next')next=pool[(Math.max(-1,pool.findIndex(entry=>entry.item.id===this.current))+1)%pool.length];
      // Repeated explicit Show now also restarts this slot's dwell.
      this.since=now;
    }else if(current&&!blocked&&!interrupted&&now-this.since>=current.item.durationSeconds*1000){
      next=pool[(pool.indexOf(current)+1)%pool.length];this.since=now;
    }
    if(next.item.id!==this.current){this.current=next.item.id;this.since=now;}
    return {...next,since:this.since};
  }
}
