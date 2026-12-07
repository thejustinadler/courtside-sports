import {UfcDisplayDelay} from './ufc-display-delay.mjs';
import {ownsSelection} from './card-selection.mjs';
import {SelectionPool} from './selection-pool.mjs';
import {upcomingGames} from './schedule.mjs';
// Local display delay, not an upstream latency guarantee. Whole game snapshots
// are retained together; score, clock, state, stats and events never split.
export class DisplayDelay {
  constructor(){this.games=new Map();this.released=new Map();this.liveSeen=new Set();this.historyUncertain=false;this.pool=new SelectionPool();this.lastNow=null;this.ufc=new UfcDisplayDelay();}
  project(feed,config,now=Date.now()){
    if(!Number.isFinite(now))throw new Error('Invalid display clock');
    if(this.lastNow!==null&&now<this.lastNow){this.games.clear();this.pool=new SelectionPool();}
    this.lastNow=now;
    const settingsKey=JSON.stringify([config.nflDelaySeconds??10,config.nhlDelaySeconds??10,config.ncaafDelaySeconds??10,config.nbaDelaySeconds??10,config.ncaabDelaySeconds??10]);
    if(this.settingsKey!==settingsKey){this.pool=new SelectionPool();this.settingsKey=settingsKey;}
    const requested=new Set(config.selectedIds?.length?config.selectedIds:[config.selectedId].filter(Boolean));
    const eligible=game=>config.mode==='redzone'?game.league==='NFL':requested.has(game.id)||game.league==='UFC'&&[...requested].some(id=>ownsSelection(game,id));
    const present=new Set((feed.games||[]).filter(eligible).map(g=>g.league+':'+g.id));
    for(const key of this.released.keys())if(!present.has(key))this.released.delete(key);
    const remember=(key,game,at)=>{if(!eligible(game))return;const copy=structuredClone(game),size=JSON.stringify(copy).length*4;if(size>2097152)return;this.released.set(key,{game:copy,at,size});let total=[...this.released.values()].reduce((sum,r)=>sum+r.size,0);for(const [old,r]of this.released){if(this.released.size<=32&&total<=8388608)break;total-=r.size;this.released.delete(old);}};
    const ufc=this.ufc.project(feed.games||[],config.ufcDelaySeconds??0,now,eligible);
    const output=[],buffering=[...ufc.buffering],shells=[...ufc.shells];
    const projectedUfc=new Map(ufc.games.map(g=>[g.id,g])),presentIds=new Set((feed.games||[]).map(g=>g.id));
    const projectedGames=(feed.games||[]).flatMap(g=>g.league==='UFC'&&!g.sample?(projectedUfc.has(g.id)?[projectedUfc.get(g.id)]:[]):[g]);
    projectedGames.push(...ufc.games.filter(g=>!presentIds.has(g.id)));
    for(const game of projectedGames){
      if(!['NFL','NHL','NCAAF','NBA','NCAAB'].includes(game.league)||game.sample){output.push(structuredClone(game));continue;}
      const seconds=config[{NFL:'nflDelaySeconds',NHL:'nhlDelaySeconds',NCAAF:'ncaafDelaySeconds',NBA:'nbaDelaySeconds',NCAAB:'ncaabDelaySeconds'}[game.league]]??10;
      const delay=Math.max(0,Math.min(120,seconds))*1000;
      const key=game.league+':'+game.id;
      let record=this.games.get(key);
      // Scheduled previews and games already final before this display observed
      // any live state are immediate. They do not consume live history capacity.
      if(game.status==='inprogress'){this.liveSeen.add(key);if(this.liveSeen.size>4096){this.liveSeen.delete(this.liveSeen.values().next().value);this.historyUncertain=true;}}
      if(game.status==='scheduled'||game.status==='final'&&!record?.seenLive&&!this.liveSeen.has(key)&&!this.historyUncertain){output.push(structuredClone(game));continue;}
      if(!record){record={samples:[],lastSeen:now,seenLive:this.liveSeen.has(key)||this.historyUncertain};this.games.set(key,record);}
      if(game.status==='inprogress')record.seenLive=true;
      record.lastSeen=now;
      const signature=JSON.stringify(game),last=record.samples.at(-1);
      if(last?.signature!==signature&&signature.length<=524288)record.samples.push({at:now,signature,game:structuredClone(game)});
      // Keep one sample before the retention edge, plus all newer snapshots.
      while(record.samples.length>1&&record.samples[1].at<now-180000)record.samples.shift();
      if(record.samples.length>64)record.samples.splice(0,record.samples.length-64);
      if(delay===0){output.push(structuredClone(game));remember(key,game,now);continue;}
      const snapshot=record.samples.findLast(sample=>sample.at<=now-delay);
      const held=this.released.get(key);
      if(snapshot&&(!held||snapshot.at>=held.at)){
        output.push({...structuredClone(snapshot.game),displayDelaySeconds:delay/1000});remember(key,snapshot.game,snapshot.at);
      }else{
        buffering.push(game.id);
        if(held)output.push({...structuredClone(held.game),displayDelaySeconds:delay/1000,displayFrozen:true});
        else if(eligible(game))shells.push({id:game.id,league:game.league,startsAt:game.startsAt,teams:(game.teams||[]).map(team=>Object.fromEntries(['id','name','code','color','logo','homeAway'].filter(k=>team[k]!==undefined).map(k=>[k,structuredClone(team[k])])))});
      }
    }
    for(const [key,record]of this.games)if(record.lastSeen<now-180000)this.games.delete(key);
    // Approximate JS string+object budget; scheduled slates cannot evict live
    // histories. Drop oldest histories rather than expose a too-new snapshot.
    let size=[...this.games.values()].reduce((sum,r)=>sum+r.samples.reduce((n,s)=>n+s.signature.length*4,0),0);
    for(const [key,record]of this.games){if(this.games.size<=128&&size<=16777216)break;size-=record.samples.reduce((n,s)=>n+s.signature.length*4,0);this.games.delete(key);}
    shells.sort((a,b)=>(a.id===config.selectedId?-1:0)-(b.id===config.selectedId?-1:0));
    const games=output;
    // Rebuild the TV's automatic/manual pool from delayed objects only. This
    // pool has never seen raw live snapshots and cannot restore a spoiler.
    for(const id of buffering)this.pool.snapshots.delete(id);
    const byId=new Map((feed.games||[]).map(game=>[game.id,game]));
    // A selected live game can be known while its picture is still warming
    // up. Keep its delay shell without exposing that raw picture.
    const pendingSelected=buffering.filter(id=>requested.has(id)).map(id=>byId.get(id)).filter(Boolean);
    const rotation=this.pool.resolve(games,config,now,{stale:feed.stale,pendingSelected});
    const selected=games.find(g=>g.id===config.selectedId||g.featuredForCard===config.selectedId);
    return {...feed,games,rotation,selectedId:selected?.id||null,
      upcoming:upcomingGames(games,config,now),
      delayBufferingIds:buffering,delayBufferingGames:shells,
      delayBuffering:buffering.some(id=>{const game=feed.games.find(g=>g.id===id);return config.mode==='redzone'?game?.league==='NFL':requested.has(id);})&&!rotation.entries.some(e=>e.gameId),
      displayDelay:{NFL:config.nflDelaySeconds??10,NHL:config.nhlDelaySeconds??10,NCAAF:config.ncaafDelaySeconds??10,UFC:config.ufcDelaySeconds??0,NBA:config.nbaDelaySeconds??10,NCAAB:config.ncaabDelaySeconds??10}};
  }
}
