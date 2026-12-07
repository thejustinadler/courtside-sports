// Area preferences are separate from the legacy source catalog. Missing values
// migrate once, without changing game picks, timings or spoiler protections.
const leagues=['NFL','NHL','NCAAF','UFC','NBA','NCAAB','BOXING'];
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>{if(!object(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw new Error('Invalid app area settings.');};
const flag=v=>{if(typeof v!=='boolean')throw new Error('Invalid app area toggle.');return v;};
const sports=v=>{if(!Array.isArray(v)||v.some(l=>!leagues.includes(l)))throw new Error('Choose supported Game Scroll leagues.');return [...new Set(v)];};
export function sanitizeAppAreas(value,config){
  const catalog=config.tvPlaylist;
  // Retired user pause cannot leave a screen frozen behind a removed control.
  if(value.gamesPaused!=null)flag(value.gamesPaused);
  const gamesPaused=false;
  let scroll=value.gameScroll;
  if(scroll==null){
    const liveEnabled=config.liveLeagues.length>0;
    const upcomingEnabled=config.showUpcomingGames&&config.upcomingLeagues.length>0;
    scroll={mode:liveEnabled?(upcomingEnabled?'auto':'live'):(upcomingEnabled?'upcoming':'off'),liveLeagues:config.liveLeagues,upcomingLeagues:config.upcomingLeagues,paused:false};
  }
  keys(scroll,['mode','liveLeagues','upcomingLeagues','paused']);
  if(!['auto','live','upcoming','off'].includes(scroll.mode))throw new Error('Choose Auto, Live only, Upcoming only or Off for Game Scroll.');
  const gameScroll={mode:scroll.mode,liveLeagues:sports(scroll.liveLeagues),upcomingLeagues:sports(scroll.upcomingLeagues),paused:flag(scroll.paused)};
  let stats=value.statsCards;
  if(stats==null){
    const selected=catalog.items.filter(i=>i.enabled&&i.kind!=='games');
    stats={enabled:catalog.enabled,cards:['left','right'].map((id,index)=>({id,mode:'rotate',itemIds:selected.filter(i=>index===0?i.kind==='standings':i.kind==='leaders').map(i=>i.id),seconds:catalog.cardSeconds,paused:catalog.tickerPaused}))};
  }
  keys(stats,['enabled','cards']);flag(stats.enabled);
  if(!Array.isArray(stats.cards)||stats.cards.length!==2)throw new Error('Configure exactly two Leaderboard cards.');
  const ids=new Set(catalog.items.filter(i=>i.kind!=='games').map(i=>i.id));
  const cards=['left','right'].map(id=>{
    const card=stats.cards.find(c=>c?.id===id);keys(card,['id','mode','itemIds','seconds','paused']);
    if(!['fixed','rotate'].includes(card.mode)||!Array.isArray(card.itemIds)||card.itemIds.length>24||card.itemIds.some(i=>typeof i!=='string'||!ids.has(i)))throw new Error('Choose saved standings or leaders for each Stats Card.');
    if(!Number.isInteger(card.seconds)||card.seconds<6||card.seconds>60)throw new Error('Stats Card pages must last 6–60 seconds.');
    return {id,mode:card.mode,itemIds:[...new Set(card.itemIds)],seconds:card.seconds,paused:flag(card.paused)};
  });
  return {gamesPaused,gameScroll,statsCards:{enabled:stats.enabled,cards}};
}
