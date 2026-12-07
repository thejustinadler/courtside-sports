// Normalize one reviewed promoter card and optional, independently verified bout
// updates. A card start time and a result alone never imply that a bout is live.
import {validScheduleDate} from './schedule.mjs';
const ID=/^[a-z0-9][a-z0-9-]{0,79}$/;
const COUNTRY_OFFSET=/(?:Z|[+-][0-9]{2}:[0-9]{2})$/;
const utc=s=>typeof s==='string'&&COUNTRY_OFFSET.test(s)&&Number.isFinite(Date.parse(s))?new Date(s).toISOString():null;
const name=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=120?s.trim():null;
const id=s=>typeof s==='string'&&ID.test(s)?s:null;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
const MAX_ROUND_SNAPSHOT_MS=45_000;
const MAX_CARD_SNAPSHOT_MS=72*60*60*1000;
const OUTCOMES=new Set(['KO','TKO','UD','SD','MD','TD','RTD','DQ','DRAW','NC']);
const pairKey=pair=>JSON.stringify([...pair].sort());

export function normalizeBoxingCard(card,{updates=[],now=Date.now(),curated=false}={}){
  const eventId=id(card?.id), title=name(card?.title), checked=Date.parse(utc(card?.checkedAt)??'');
  if(!eventId||!title||!Number.isFinite(checked)||checked>now||(!curated&&now-checked>MAX_CARD_SNAPSHOT_MS)||!Array.isArray(card.bouts)||card.bouts.length===0||card.bouts.length>40)return null;
  const ids=new Set(), pairs=new Set(), fighters=new Set(), games=[];
  for(const [index,bout] of card.bouts.entries()){
    if(!id(bout?.id)||ids.has(bout.id)||!Array.isArray(bout.fighters)||bout.fighters.length!==2)return null;
    ids.add(bout.id);
    const teams=bout.fighters.map(f=>({id:id(f?.id),name:name(f?.name),score:null,code:name(f?.name)?.split(/\s+/).map(w=>w[0]).slice(0,3).join('')||'BOX',record:typeof f?.record==='string'&&/^\d{1,3}-\d{1,3}-\d{1,3}$/.test(f.record)?f.record:null}));
    if(teams.some(t=>!t.id||!t.name||fighters.has(t.id))||teams[0].id===teams[1].id)return null;
    teams.forEach(t=>fighters.add(t.id));
    const matchup=pairKey(teams.map(t=>t.id));if(pairs.has(matchup))return null;pairs.add(matchup);
    const rounds=int(bout.rounds,1,15),startsAt=utc(bout.segmentStartsAt)||utc(card.startsAt);
    const dateOnly=startsAt===null&&card.timeTbd===true&&validScheduleDate(card.sourceDate);
    if(!startsAt&&!dateOnly)return null;
    const compatible=(Array.isArray(updates)?updates:[]).filter(u=>u?.eventId===eventId&&u?.boutId===bout.id&&Array.isArray(u.fighterIds)&&u.fighterIds.length===2&&pairKey(u.fighterIds)===matchup);
    let status='scheduled',statusLabel='Scheduled',result=null,period=null,stats=[],clock=null;
    if(startsAt&&compatible.length===1){
      const u=compatible[0],stamp=Date.parse(utc(u.observedAt)??'');
      if(u.state==='live'&&stamp>=Date.parse(startsAt)&&stamp<=now&&now-stamp<=MAX_ROUND_SNAPSHOT_MS){
        const round=int(u.round,1,rounds??15),clockSeconds=int(u.clockSeconds,0,180);
        if(round!==null){
          status='inprogress';statusLabel='Live';period='R'+round;
          if(clockSeconds!==null)clock=Math.floor(clockSeconds/60)+':'+String(clockSeconds%60).padStart(2,'0');
          for(const [key,label] of [['landed','Punches landed'],['thrown','Punches thrown'],['knockdowns','Knockdowns']]){
            const a=int(u.fighters?.[teams[0].id]?.[key],0,3000),b=int(u.fighters?.[teams[1].id]?.[key],0,3000);
            if(a!==null&&b!==null)stats.push({label,values:[a,b]});
          }
        }
      }else if(u.state==='final'&&stamp>=Date.parse(startsAt)&&stamp<=now&&OUTCOMES.has(u.method)){
        const noWinner=u.method==='DRAW'||u.method==='NC';
        if(noWinner?u.winnerId==null:teams.some(t=>t.id===u.winnerId)){
          status='final';statusLabel='Final';result={method:u.method,winnerId:noWinner?null:u.winnerId,round:int(u.round,1,rounds??15)};
        }
      }
    }
    games.push({id:'boxing-'+eventId+'-'+bout.id,league:'BOXING',eventId,competitionId:bout.id,cardTitle:title,title:teams.map(t=>t.name).join(' vs. '),teams,
      status,statusLabel:curated&&status==='scheduled'&&startsAt&&now>=Date.parse(startsAt)?'Awaiting confirmed result':statusLabel,startsAt,cardStartsAt:utc(card.startsAt),sourceDate:dateOnly?card.sourceDate:startsAt.slice(0,10),...(dateOnly?{timeTbd:true,timeValid:false}:{}),clock,period,stats,plays:[],rounds,result,
      sourceUrl:card.sourceUrl??null,...(curated&&id(card.promotionId)?{boxingPromotionId:card.promotionId}:{}),venue:name(card.venue),division:name(bout.division),broadcast:name(bout.broadcast),
      completionConfirmed:status==='final',scoreboardFetchedAt:new Date(checked).toISOString(),boxingBilling:index,
      clockNote:'Source snapshot; not interpolated',boxingCurated:curated,broadcasts:[],tape:Array.isArray(bout.tape)?bout.tape:[],boutTitle:name(bout.title),capabilities:{stats:stats.length>0,plays:false}});
  }
  if(games.filter(g=>g.status==='inprogress').length>1)for(const game of games)if(game.status==='inprogress')Object.assign(game,{status:'scheduled',statusLabel:'Live bout unconfirmed',clock:null,period:null,stats:[],capabilities:{stats:false,plays:false}});
  return {id:'boxing-card:'+eventId,title,games};
}

// Whole-card selection with a live bout taking priority only when uniquely confirmed.
export function boxingFeatured(card,{now=Date.now(),since=now}={}){
  if(!card?.games?.length)return null;
  const live=card.games.filter(b=>b.status==='inprogress');
  if(live.length===1)return live[0];
  const upcoming=card.games.filter(b=>b.status==='scheduled');
  const pool=card.games[0]?.boxingCurated?card.games:upcoming.length?upcoming:card.games;
  return pool[Math.floor(Math.max(0,now-since)/20_000)%pool.length];
}
