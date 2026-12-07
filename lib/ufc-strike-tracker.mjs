// Cumulative source snapshots, not a strike-by-strike feed. One pulse per
// changed region, never one invented hit per count or an inferred sequence.
export class UfcStrikeTracker {
  constructor(){this.reset();}
  reset(){this.id=null;this.previous=null;this.high=new Map();}
  observe(game,{fresh=true,enabled=true,visible=true,now=Date.now()}={}){
    if(game?.league!=='UFC'){this.reset();return [];}
    if(this.id!==game.id){this.reset();this.id=game.id;}
    const ready=Boolean(fresh&&enabled&&visible&&!game.sample&&!game.statsStale&&!game.scoreboardStale&&game.status==='inprogress');
    const rows=game.ufcStrikeRegions||[],previous=this.previous;
    const stamp=Date.parse(game.statsFetchedAt||'');
    const rollback=Number.isFinite(stamp)&&Number.isFinite(previous?.stamp)&&stamp<previous.stamp;
    const usable=ready&&previous?.ready&&Number.isFinite(now)&&now>=previous.now&&now-previous.now<90000&&!rollback;
    const highlights=[];
    for(const row of rows){
      if(!game.teams?.some(t=>String(t.id)===String(row.fighterId)))continue;
      for(const region of ['head','body','leg']){
        const key=`${row.fighterId}:${region}`,value=row[region],prior=previous?.values.get(key),high=this.high.get(key);
        if(!Number.isSafeInteger(value)||value<0)continue;
        if(usable&&Number.isSafeInteger(prior)&&prior>=0&&value>prior&&(high===undefined||value>high))highlights.push({fighterId:String(row.fighterId),region,delta:value-Math.max(prior,high??prior)});
        this.high.set(key,Math.max(high??value,value));
      }
    }
    const values=new Map(rows.flatMap(row=>['head','body','leg'].map(region=>[`${row.fighterId}:${region}`,row[region]])));
    this.previous={ready:ready&&!rollback,now,stamp:Number.isFinite(previous?.stamp)&&rollback?previous.stamp:stamp,values};
    return highlights;
  }
}
