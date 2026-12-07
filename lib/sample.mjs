import {scheduleWindow} from './schedule.mjs';
// Fictional scores, clocks, statistics and commentary. Never presented as real.
const team=(name,code,score,color)=>({name,code,score,color});
export const sampleGames = [
  {id:'demo-nfl-buf-kc',league:'NFL',title:'Buffalo at Kansas City',status:'inprogress',statusLabel:'Sample • 4th quarter',period:'Q4',clock:'06:42',venue:'Illustrative matchup',teams:[team('Buffalo','BUF',24,'#4b8cff'),team('Kansas City','KC',21,'#ff666b')],detail:'2ND & 7  ·  KC 38',stats:[{label:'Total yards',values:['312','286']},{label:'First downs',values:['19','17']},{label:'Possession',values:['28:14','25:04']}],plays:[{time:'Q4 · 6:42',text:'Buffalo gains 3 yards. Second and seven.',type:'RUSH'},{time:'Q4 · 7:08',text:'Pass complete for 18 yards. First down.',type:'PASS'},{time:'Q4 · 7:35',text:'Buffalo takes possession at its own 41.',type:'DRIVE'}]},
  {id:'demo-nhl-tor-mtl',league:'NHL',title:'Toronto at Montréal',status:'inprogress',statusLabel:'Sample • 3rd period',period:'P3',clock:'08:17',venue:'Illustrative matchup',teams:[team('Toronto','TOR',3,'#7ba8ff'),team('Montréal','MTL',2,'#fa6e81')],detail:'EVEN STRENGTH  ·  5 ON 5',stats:[{label:'Shots on goal',values:['29','24']},{label:'Power plays',values:['1 / 3','0 / 2']},{label:'Faceoff wins',values:['54%','46%']}],plays:[{time:'P3 · 8:17',text:'Toronto wrist shot saved. Faceoff in the offensive zone.',type:'SAVE'},{time:'P3 · 9:02',text:'Montréal clears the puck out of its zone.',type:'PLAY'},{time:'P3 · 10:45',text:'Toronto scores on the power play.',type:'GOAL'}]},
  {id:'demo-ncaaf-ore-osu',league:'NCAAF',title:'Oregon at Ohio State',status:'inprogress',statusLabel:'Sample • 3rd quarter',period:'Q3',clock:'11:28',venue:'Illustrative matchup',teams:[team('Oregon','ORE',17,'#b4ed55'),team('Ohio State','OSU',14,'#ff7171')],detail:'1ST & 10  ·  ORE 42',stats:[{label:'Total yards',values:['265','241']},{label:'Passing yards',values:['182','156']},{label:'Rushing yards',values:['83','85']}],plays:[{time:'Q3 · 11:28',text:'Oregon completes a pass for a first down.',type:'PASS'},{time:'Q3 · 12:10',text:'Oregon runs for 6 yards.',type:'RUSH'}]},
  {id:'demo-ufc-main',league:'UFC',title:'Illustrative main event',status:'inprogress',statusLabel:'Sample • round 3',period:'R3',clock:'02:18',venue:'Fictional fighters · sample only',teams:[team('Alex North','NORTH',null,'#f97478'),team('Jordan West','WEST',null,'#81a9ff')],detail:'LIGHTWEIGHT  ·  5 × 5 MIN',stats:[{label:'Significant strikes',values:['48','42']},{label:'Takedowns',values:['2 / 4','0 / 2']},{label:'Control time',values:['3:21','1:12']}],plays:[{time:'R3 · 2:18',text:'North lands a short combination and moves out of range.',type:'STRIKES'},{time:'R3 · 3:04',text:'West defends a takedown. Both fighters return to the center.',type:'DEFENSE'}]},
  {id:'demo-nfl-sea-sf',league:'NFL',title:'Seattle at San Francisco',status:'scheduled',statusLabel:'Sample • upcoming',clock:null,period:null,venue:'Illustrative matchup',teams:[team('Seattle','SEA',null,'#a5d96b'),team('San Francisco','SF',null,'#f87c75')],detail:'SCHEDULE PREVIEW',stats:[],plays:[]}
].map(g=>({...g,sample:true,provider:'Fictional demo'}));

// Sample schedule dates move with the chosen window, but all events remain fictional.
export function sampleSlate(nowMillis, config={}) {
  const base=scheduleWindow(config,nowMillis).startDate;
  const dateAt=(offset,hour=19)=>{const date=new Date(base+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+offset);date.setUTCHours(hour,0,0,0);return date.toISOString();};
  const scheduled=(id,league,names,codes,offset,extra={})=>({id,league,title:names.join(' vs. '),status:'scheduled',statusLabel:'Sample • scheduled',scheduleStatus:'STATUS_SCHEDULED',startsAt:dateAt(offset),sourceDate:dateAt(offset).slice(0,10),clock:null,period:null,venue:'Fictional schedule · sample only',teams:names.map((n,i)=>team(n,codes[i],null,i?'#f97478':'#7ba8ff')),stats:[],plays:[],sample:true,provider:'Fictional demo',...extra});
  return [...sampleGames.map(g=>g.status==='scheduled'?{...g,startsAt:dateAt(1),sourceDate:dateAt(1).slice(0,10)}:g),
    scheduled('demo-next-nhl','NHL',['Toronto','Vancouver'],['TOR','VAN'],0),
    scheduled('demo-next-ncaaf','NCAAF',['Oregon','Michigan'],['ORE','MICH'],1),
    scheduled('demo-next-nfl','NFL',['Buffalo','Miami'],['BUF','MIA'],2),
    scheduled('demo-card-main','UFC',['Alex North','Jordan West'],['NORTH','WEST'],2,{eventId:'demo-next-card',cardTitle:'Sample Fight Night',cardStartsAt:dateAt(2)}),
    scheduled('demo-card-bout2','UFC',['Riley Stone','Morgan Lake'],['STONE','LAKE'],2,{eventId:'demo-next-card',cardTitle:'Sample Fight Night',cardStartsAt:dateAt(2)}),
    scheduled('demo-next-nhl2','NHL',['Montréal','Ottawa'],['MTL','OTT'],3),
    scheduled('demo-next-nfl2','NFL',['Seattle','Chicago'],['SEA','CHI'],4),
    scheduled('demo-next-ncaaf-tbd','NCAAF',['Ohio State','Wisconsin'],['OSU','WIS'],5,{timeTbd:true}),
    scheduled('demo-next-nhl3','NHL',['Toronto','Boston'],['TOR','BOS'],6)
  ];
}

// Frozen, fictional illustration fixtures. No real player identities or pictures.
for(const game of sampleGames){
  game.teams.forEach(team=>{team.id=team.code;});
  if(game.status==='scheduled')continue;
  game.plays=game.plays.map((play,i)=>({...play,id:`${game.id}-play-${i}`,teamId:game.teams[0].id,participants:[],scoringType:null}));
  const football=['NFL','NCAAF'].includes(game.league),latest=game.plays[0];
  game.liveDetails={surface:{kind:football?'football':game.league==='NHL'?'rink':'octagon',available:football,start:football?{x:game.league==='NFL'?59:30,label:game.league==='NFL'?'KC 41':'ORE 30',teamId:game.teams[0].id}:null,end:football?{x:game.league==='NFL'?62:42,label:game.league==='NFL'?'KC 38':'ORE 42',teamId:game.teams[0].id}:null,note:football?'Fictional play endpoints · diagram only, not a player route.':game.league==='NHL'?'Fictional rink illustration · no puck or player tracking.':'Fictional octagon illustration · no fighter tracking.'},situation:{text:game.detail,gain:football?game.league==='NFL'?3:12:null},plays:game.plays,latestPlayId:latest?.id,winnerTeamId:null,players:game.league==='UFC'?game.teams.map(t=>({id:t.id,name:t.name,teamId:t.id,role:'Fictional fighter',stats:[]})):[{id:game.id+'-player',name:game.league==='NHL'?'Casey Rivers':'Jordan Reed',teamId:game.teams[0].id,role:'Fictional player',stats:[{label:football?'YDS':'SOG',value:football?'83':'4'}]}]};
}
