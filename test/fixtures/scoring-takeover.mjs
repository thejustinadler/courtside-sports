import {normalizeLiveDetails} from '../../lib/live-data.mjs';
export const takeoverNow=Date.parse('2026-11-16T03:00:00Z');
export function takeoverFixture(league='NFL'){
 const sport={NFL:'nfl',NCAAF:'college-football',NHL:'nhl'}[league],pid=league==='NHL'?'5103645':'8439',stamp=new Date(takeoverNow).toISOString();
 const game={id:`espn-${league}-900001`,eventId:'900001',competitionId:'900001',league,status:'inprogress',statusLabel:'Live',startsAt:'2026-11-16T02:00:00Z',period:league==='NHL'?'P2':'Q3',clock:'8:21',scoreboardFetchedAt:stamp,statsFetchedAt:stamp,sample:false,teams:[{id:'1',name:'Harbor City Athletics',code:'HCA',color:'#34a4d4',homeAway:'away',score:league==='NHL'?2:14,logo:'https://a.espncdn.com/i/teamlogos/nfl/500/buf.png'},{id:'2',name:'Mountain Valley United',code:'MVU',color:'#ca565e',homeAway:'home',score:league==='NHL'?1:10}],stats:[],plays:[]};
 const kind=league==='NHL'?'goal':'touchdown';
 const participant=(id,name,type)=>({type,athlete:{id,displayName:name,team:{id:'1'},headshot:{href:`https://a.espncdn.com/i/headshots/${sport}/players/full/${id}.png`}}});
 const parts=[participant(pid,'Jordan Ellis','scorer'),...(league==='NHL'?[participant('9002','Avery Cole','assister'),participant('9003','Riley Morgan','assister')]:[participant('9004','Taylor Lane','passer')])];
 const raw={header:{id:game.eventId,competitions:[{id:game.competitionId,date:game.startsAt,competitors:game.teams.map(t=>({id:t.id})),status:{type:{state:'in'}}}]},plays:[{id:'prior',text:'Previous reported play',type:{text:'Play'}},{id:'score-1',text:'Fictional review scoring play',type:{text:league==='NHL'?'Goal':'Passing Touchdown'},team:{id:'1'},scoringPlay:true,scoringType:{name:kind},awayScore:game.teams[0].score,homeScore:game.teams[1].score,statYardage:league==='NHL'?undefined:27,participants:parts}]};
 game.liveDetails=normalizeLiveDetails(raw,game,{now:takeoverNow});game.plays=game.liveDetails.plays;
 const play=game.liveDetails.plays.find(p=>p.id==='score-1');const event={kind,key:game.id+':score-1',teamId:'1',play,player:play.participants.find(p=>p.id===play.scorerId)};
 return {game,event,raw};
}
