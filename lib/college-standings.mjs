// Verified ESPN FBS structure, November 11 2026. A new season or realignment
// requires re-verification; partial tables must not become a national table.
export const FBS_2026_COUNTS=Object.freeze({'151':14,'1':17,'4':16,'5':18,'12':10,'18':2,'15':13,'17':10,'9':8,'8':16,'37':14});
const record=(stats,type)=>{
 const matches=stats.filter(s=>s?.type===type);
 if(matches.length!==1||typeof matches[0].displayValue!=='string')throw Error('FBS record scope is unavailable.');
 const match=/^(\d{1,2})-(\d{1,2})$/.exec(matches[0].displayValue.trim());
 if(!match)throw Error('FBS record is malformed.');
 return {wins:Number(match[1]),losses:Number(match[2])};
};
export function normalizeCollegeStandings(raw,{fetchedAt,url,teamOf,seasonOf}){
 if(raw?.id!=='80'||raw.uid!=='s:20~l:23~g:80'||raw.name!=='FBS'||raw.season?.year!==2026||!Array.isArray(raw.children))throw Error('Verified 2026 FBS standings are unavailable.');
 const ids=raw.children.map(c=>String(c?.id));
 if(ids.length!==Object.keys(FBS_2026_COUNTS).length||new Set(ids).size!==ids.length||ids.some(id=>!Object.hasOwn(FBS_2026_COUNTS,id)))throw Error('FBS conference coverage is incomplete.');
 const groups=[],seen=new Set();let season=null;
 for(const conference of raw.children){
  if(typeof conference.name!=='string'||!conference.name.trim())throw Error('FBS conference identity is unavailable.');
  const conferenceId=String(conference.id),nested=conferenceId==='37';
  const tables=nested?conference.children:[conference];
  if(!Array.isArray(tables)||nested&&(tables.length!==2||new Set(tables.map(t=>String(t?.id))).size!==2||tables.some(t=>!['167','168'].includes(String(t?.id))))||!nested&&conference.children?.length)throw Error('FBS division coverage is unverified.');
  let count=0;
  for(const group of tables){
   const table=group.standings,next=seasonOf(table,{standings:true});
   if(!next||next.year!==2026||next.type!==2||season&&JSON.stringify(next)!==JSON.stringify(season)||!Array.isArray(table?.entries)||!table.entries.length||nested&&table.entries.length!==7)throw Error('FBS standings season or table is incomplete.');
   season=next;
   const rows=table.entries.map((entry,index)=>{
    const team=teamOf(entry?.team),stats=entry?.stats;
    if(!team||seen.has(team.id)||!Array.isArray(stats))throw Error('Unverified or duplicated FBS team.');
    seen.add(team.id);count++;
    const overall=record(stats,'total'),conf=record(stats,'vsconf');
    if(conf.wins>overall.wins||conf.losses>overall.losses)throw Error('FBS conference record exceeds overall record.');
    return {rank:index+1,conferenceRank:null,team,values:{wins:overall.wins,losses:overall.losses,conferenceWins:conf.wins,conferenceLosses:conf.losses},conference:conference.name.trim().slice(0,120),conferenceId,division:nested?String(group.name||'').trim().slice(0,120):'',divisionId:nested?String(group.id):'',recordScope:'fbs-conference'};
   });
   groups.push({id:String(group.id),name:String(group.name||conference.name).slice(0,120),conference:conference.name,division:nested?group.name:'',rows});
  }
  if(count!==FBS_2026_COUNTS[conferenceId])throw Error('Incomplete FBS conference table.');
 }
 if(seen.size!==138)throw Error('Incomplete FBS standings.');
 return {id:'standings:NCAAF',kind:'standings',league:'NCAAF',title:'FBS conference standings',season,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'FBS conference and overall records in source order. These are not AP or CFP rankings. Checked time is local, not a completed-through timestamp.',groups};
}
