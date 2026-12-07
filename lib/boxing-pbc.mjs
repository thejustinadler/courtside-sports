/* Verified promoter preview; no live transport or predicted bout times. */
const tape=(a,b,ka,kb,ra,rb,sa,sb)=>[['Record',a,b],['Knockouts',ka,kb],['Reach',ra,rb],['Stance',sa,sb]];
const pair=(id, a, b, division, rounds, prelim=false, details={})=>({...details,
  id, fighters:[a,b].map(name=>({name,id:name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 -]/g,'').replace(/ /g,'-')})),
  division,rounds,segmentStartsAt:prelim?'2026-12-05T18:00:00-05:00':null,broadcast:prelim?'DAZN / Prime Video':'DAZN / Prime Video PPV',
});
export const CARD={id:'pbc-391735',title:'Benavidez vs. Cieslak',venue:'Desert Diamond Arena',startsAt:'2026-12-05T20:00:00-05:00',
  promotionId:'pbc',sourceUrl:'https://www.premierboxingchampions.com/events/391735',checkedAt:'2026-11-29T07:00:00Z',
  bouts:[
    pair('benavidez-cieslak','David Benavidez','Michal Cieslak','Cruiserweight',null,false,{title:'WBA · WBO · WBC cruiserweight unification',tape:[
      ['Record','32-0-0','28-2-0'],['Knockouts',26,22],['Reach','74½ in','79 in'],['Stance','Orthodox','Orthodox']
    ]}),
    pair('ortiz-mendoza','Vergil Ortiz Jr.','Brian Mendoza','Middleweight',10,false,{tape:tape('24-0-0','23-5-0',22,17,'70 in','70 in','Orthodox','Orthodox')}),
    pair('vargas-juarez','Emiliano Vargas','Omar Juarez','Super Lightweight',10,false,{tape:tape('18-0-0','21-2-0',15,8,'72 in','69 in','Orthodox','Orthodox')}),
    pair('tszyu-valenzuela','Nikita Tszyu','Roberto Valenzuela Jr.','Super Welterweight',10,false,{tape:tape('12-0-1','32-6-0',10,30,'65 in','—','Southpaw','Orthodox')}),
    pair('romero-stewart','Marco Romero','Cruse Stewart','Middleweight',8,false,{tape:tape('16-0-0','10-4-0',14,7,'70 in','—','Orthodox','Orthodox')}),
    pair('garcia-otoole','Elijah Garcia',"Thomas O’Toole",'Super Middleweight',10,true,{tape:tape('18-2-0','16-0-0',14,10,'71 in','—','Southpaw','Southpaw')}),
    pair('nunez-shimomachi','Luis Nunez','Toshiki Shimomachi','Featherweight',12,true,{title:'IBF featherweight title eliminator',tape:tape('24-0-0','23-1-3',16,'—','67 in','68½ in','Orthodox','Southpaw')}),
  ]};

// Manually checked Nov. 29, 2026. See docs/BOXING-PREVIEW-IDENTITY.md.
// Badge comparisons never span rankings authorities or booked weights.
const sourceUrl='https://www.premierboxingchampions.com/events/391735';
const rank=(authority,position,edition)=>({role:'contender',authority,position,edition});
const champion=authority=>({role:'champion',authority,position:null,edition:'Verified Nov 29, 2026'});
const fighter=(id,name,country,standing)=>[id,{name,country,standing}];
const bout=(division,...fighters)=>({division,fighters:new Map(fighters)});
const november='Nov 2026 ratings',october='Oct 2026 ratings';
const bouts=new Map([
 ['benavidez-cieslak',bout('Cruiserweight',
   fighter('david-benavidez','David Benavidez','US',champion('WBA/WBO')),
   fighter('michal-cieslak','Michal Cieslak','PL',champion('WBC')))],
 ['ortiz-mendoza',bout('Middleweight',
   fighter('vergil-ortiz-jr','Vergil Ortiz Jr.','US',rank('WBC',2,november)),
   fighter('brian-mendoza','Brian Mendoza','US'))],
 ['vargas-juarez',bout('Super Lightweight',
   fighter('emiliano-vargas','Emiliano Vargas','US',rank('WBC',9,november)),
   fighter('omar-juarez','Omar Juarez','US'))],
 ['tszyu-valenzuela',bout('Super Welterweight',
   fighter('nikita-tszyu','Nikita Tszyu','AU',rank('WBC',24,november)),
   fighter('roberto-valenzuela-jr','Roberto Valenzuela Jr.','MX'))],
 ['romero-stewart',bout('Middleweight',
   fighter('marco-romero','Marco Romero','US'),
   fighter('cruse-stewart','Cruse Stewart','US'))],
 ['garcia-otoole',bout('Super Middleweight',
   fighter('elijah-garcia','Elijah Garcia','US'),
   fighter('thomas-otoole','Thomas O’Toole','IE',rank('WBA',12,october)))],
 ['nunez-shimomachi',bout('Featherweight',
   fighter('luis-nunez','Luis Nunez','DO',rank('IBF',3,october)),
   fighter('toshiki-shimomachi','Toshiki Shimomachi','JP',rank('IBF',4,october)))],
]);
export function attachPbcBoxingIdentity(games){
 for(const game of games){
   if(game?.league!=='BOXING'||game.eventId!=='pbc-391735'||game.boxingPromotionId!=='pbc'||game.sourceUrl!==sourceUrl||
      game.status!=='scheduled'||game.boxingCurated!==true||game.teams?.length!==2)continue;
   const official=bouts.get(game.competitionId);
   if(!official||official.division!==game.division||new Set(game.teams.map(t=>t.id)).size!==2||
      game.teams.some(team=>official.fighters.get(team.id)?.name!==team.name))continue;
   for(const team of game.teams){
     const {country,standing}=official.fighters.get(team.id);
     team.boxingProfile={fighterId:team.id,source:'pbc-card-verified',country,eventId:game.eventId,boutId:game.competitionId,
       ...(standing?{standing:{...standing,division:official.division}}:{})};
   }
 }
}
