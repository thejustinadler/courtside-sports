import {contentUrls,normalizeStandings,normalizeLeaders,CONTENT_TTL_MS} from './league-content.mjs';
const leagues=['NFL','NHL','NCAAF'];
const idOf=i=>i.kind==='standings'?`standings:${i.league}`:`leaders:${i.league}:${i.category}`;
// Owner-authorized current aggregates for the two Leaderboard cards only.
// Separate normalized cache: nothing enters LeagueContent.safe/persisted,
// team divisions, matchup leaders, games or the broadcast-delay histories.
export class CurrentLeaderboard{
 constructor({resource=null,now=()=>Date.now(),budgetMs=6000}={}){this.resource=resource;this.now=now;this.budgetMs=budgetMs;this.cache=new Map();this.retryAt=new Map();this.pending=null;this.lastNow=null;}
 selected(config){
  if(config?.statsCards?.enabled!==true)return [];
  const ids=new Set((config.statsCards.cards||[]).flatMap(c=>c.mode==='fixed'?(c.itemIds||[]).slice(0,1):c.itemIds||[]));
  return [...new Map((config.tvPlaylist?.items||[]).filter(i=>ids.has(i.id)&&i.enabled!==false&&leagues.includes(i.league)&&['standings','leaders'].includes(i.kind)).map(i=>[idOf(i),{id:idOf(i),kind:i.kind,league:i.league,...(i.kind==='leaders'?{category:i.category}:{})}])).values()].slice(0,13);
 }
 async refresh(items){
  const deadline=Date.now()+this.budgetMs,groups=new Map();
  for(const item of items){const url=contentUrls(item.league,new Date(this.now()).toISOString().slice(0,10))[item.kind];if(!groups.has(url))groups.set(url,[]);groups.get(url).push(item);}
  for(const [url,group]of groups){
   const now=this.now();if(Date.now()>=deadline||now<(this.retryAt.get(url)||0))continue;
   if(group.every(i=>{const d=this.cache.get(i.id);return d&&Date.parse(d.expiresAt)>now;}))continue;
   this.retryAt.set(url,now+30000);
   try{
    const result=await this.resource(url,CONTENT_TTL_MS,{deadline}),at=Date.parse(result?.fetchedAt||''),checked=this.now();
    if(result?.error||result?.stale||!Number.isFinite(at)||at>checked||checked-at>=CONTENT_TTL_MS)continue;
    for(const item of group){try{
     const data=item.kind==='standings'?normalizeStandings(result.data,item.league,{url,fetchedAt:result.fetchedAt}):normalizeLeaders(result.data,item.league,item.category,{url,fetchedAt:result.fetchedAt});
     this.cache.set(item.id,{...data,leaderboardOnly:true,scopeLabel:item.category==='savePct'?'Current ESPN leaders · SV%':'Current season total',expiresAt:new Date(at+CONTENT_TTL_MS).toISOString(),note:'Current source aggregate for Leaderboard only; may include ongoing games.'});
    }catch{/* Missing or invalid categories never borrow another row. */}}
   }catch{/* Existing provider backoff and request budgets stay authoritative. */}
  }
  while(this.cache.size>39)this.cache.delete(this.cache.keys().next().value);
  while(this.retryAt.size>12)this.retryAt.delete(this.retryAt.keys().next().value);
 }
 async get(config,feed,safeDatasets=[],{waitForRefresh=false}={}){
  const now=this.now();if(this.lastNow!==null&&now<this.lastNow){this.cache.clear();this.retryAt.clear();}this.lastNow=now;
  const items=this.selected(config);
  if(!this.resource||feed?.provider!=='espn'||feed.sourceDatePinned||!items.length)return structuredClone(safeDatasets);
  if(!this.pending)this.pending=this.refresh(items).finally(()=>{this.pending=null;});
  if(waitForRefresh)await this.pending;
  const ids=new Set(items.map(i=>i.id)),rows=safeDatasets.filter(d=>!ids.has(d.id)).map(d=>structuredClone(d));
  for(const item of items){const data=this.cache.get(item.id),at=this.now(),years=new Set((feed.games||[]).filter(g=>g.league===item.league&&!g.sample&&Number.isInteger(g.season?.year)).map(g=>g.season.year)),seasonMatches=years.size===0||years.size===1&&years.has(data?.season?.year);rows.push(data&&seasonMatches&&Date.parse(data.fetchedAt)<=at&&Date.parse(data.expiresAt)>at?structuredClone(data):{...item,status:'unavailable',leaderboardOnly:true,title:`${item.league} ${item.kind}`,rows:[],groups:[],fetchedAt:null,note:'Current Leaderboard data is pending or unavailable. No game display data is substituted.'});}
  return rows;
 }
}
