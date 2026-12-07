// Optional, server-only prices for the exact two scheduled fighters.
// A three-outcome quote is never converted to a two-outcome market.
const POLL=20*60_000, MAX_AGE=30*60_000, WINDOW=36*60*60_000, MATCH_WINDOW=9*60*60_000;
const bookOrder=['fanduel','draftkings','betmgm','caesars','bet365','fanatics','betrivers','hardrockbet','thescorebet'];
const name=s=>{
 if(typeof s!=='string'||s.length>120)return '';
 const n=s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 return n==='vergil ortiz jr'?'vergil ortiz':n;
};
const pair=(a,b)=>a&&b&&a!==b?[a,b].sort().join('|'):'';
const start=g=>Date.parse(g?.startsAt||'');
const scheduled=(g,now)=>g?.league==='BOXING'&&g.status==='scheduled'&&!g.scoreboardStale&&!g.sample&&!g.selectedSnapshot&&Number.isFinite(start(g))&&start(g)>now;
const validPrice=n=>Number.isSafeInteger(n)&&Math.abs(n)>=100&&Math.abs(n)<=1000000;
const asDate=ms=>new Date(ms).toISOString();
export function normalizeBoxingMoneyline(games,game,{now=Date.now(),checkedAt}={}){
 if(!scheduled(game,now)||!Array.isArray(games)||!Number.isFinite(checkedAt)||checkedAt>now||now-checkedAt>MAX_AGE||game.teams?.length!==2)return null;
 const ids=game.teams.map(t=>t.id),names=game.teams.map(t=>name(t.name)),match=pair(...names);
 if(!match||new Set(ids).size!==2||ids.some(id=>typeof id!=='string'||!id))return null;
 const events=games.filter(e=>e?.sport_key==='boxing_boxing'&&pair(name(e.home_team),name(e.away_team))===match&&
   Number.isFinite(Date.parse(e.commence_time))&&Date.parse(e.commence_time)>now&&Math.abs(Date.parse(e.commence_time)-start(game))<=MATCH_WINDOW);
 if(events.length!==1||!Array.isArray(events[0].bookmakers))return null;
 const quotes=[];
 for(const book of events[0].bookmakers){
  const key=book?.key,title=book?.title,rank=bookOrder.indexOf(key);
  if(typeof key!=='string'||!/^[a-z0-9_-]{1,40}$/.test(key)||typeof title!=='string'||!title.trim()||title.length>80||book.suspended||!Array.isArray(book.markets))continue;
  const offers=book.markets.filter(m=>m?.key==='h2h');
  if(offers.length!==1)continue;
  const m=offers[0],updated=Date.parse(m.last_update||book.last_update||'');
  if(!Number.isFinite(updated)||updated>now||now-updated>MAX_AGE||m.suspended||!Array.isArray(m.outcomes)||m.outcomes.length!==2)continue;
  const prices=m.outcomes.map(o=>[name(o?.name),o?.price]);
  if(pair(prices[0][0],prices[1][0])!==match||prices.some(([,p])=>!validPrice(p)))continue;
  quotes.push({key,title:title.trim(),rank:rank<0?bookOrder.length:rank,updated,prices:new Map(prices)});
 }
 const b=quotes.sort((a,b)=>a.rank-b.rank||b.updated-a.updated||a.key.localeCompare(b.key))[0];
 if(!b)return null;
 return {market:'moneyline',marketType:'two-way',format:'american',provider:{id:b.key,name:b.title},
  source:'The Odds API',checkedAt:asDate(checkedAt),sourceUpdatedAt:asDate(b.updated),
  outcomes:ids.map((competitorId,i)=>{const price=b.prices.get(names[i]);return {competitorId,price,display:price>0?'+'+price:String(price)};})};
}
export class BoxingMoneylineFeed{
 #key; #region; #fetch; #clock; #data=[]; #checkedAt; #next=0; #pending=null;
 constructor({apiKey,region='us',fetcher=fetch,now=Date.now}={}){
  this.#key=typeof apiKey==='string'&&/^[A-Za-z0-9_-]{12,128}$/.test(apiKey)?apiKey:null;
  this.#region=['us','us2','uk','eu','au'].includes(region)?region:'us';
  this.#fetch=fetcher;this.#clock=now;
 }
 refresh(games){
  const now=this.#clock();
  if(!this.#key||now<this.#next||!games.some(g=>scheduled(g,now)&&start(g)-now<=WINDOW))return this.#pending;
  if(this.#pending)return this.#pending;
  this.#next=now+POLL;
  this.#pending=this.#request().finally(()=>{this.#pending=null;});
  return this.#pending;
 }
 async #request(){
  const url=new URL('https://api.the-odds-api.com/v4/sports/boxing_boxing/odds');
  url.search=new URLSearchParams({apiKey:this.#key,regions:this.#region,markets:'h2h',oddsFormat:'american'});
  try {
   const r=await this.#fetch(url.toString(),{signal:AbortSignal.timeout(5000),redirect:'error',headers:{accept:'application/json'}});
   if([401,403,429].includes(r.status)){this.#next=this.#clock()+6*60*60_000;return;}
   if(!r.ok)return;
   const raw=await r.json();
   if(!Array.isArray(raw)||raw.length>250)return;
   this.#data=raw;this.#checkedAt=this.#clock();
  } catch{/* Optional; never log credential-bearing upstream URL or fail a preview. */}
 }
 apply(games){
  const now=this.#clock();
  for(const g of games){
   if(g.league!=='BOXING')continue;
   const odds=normalizeBoxingMoneyline(this.#data,g,{now,checkedAt:this.#checkedAt});
   if(odds)g.odds=odds;
   else delete g.odds;
  }
  void this.refresh(games);
 }
}

