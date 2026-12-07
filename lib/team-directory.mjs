import {readFile,writeFile,rename,stat} from 'node:fs/promises';
import path from 'node:path';
import catalog from './team-catalog.json' with {type:'json'};
import {TEAM_LEAGUES,sanitizeFavorites,favoriteKey} from './favorites.mjs';
export const DIRECTORY_TTL=86400000;
export const DIRECTORY_URLS={NFL:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams?limit=1000',NHL:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams?limit=1000',NBA:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams?limit=1000',NCAAB:'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams?limit=1000',NCAAF:'https://site.api.espn.com/apis/v2/sports/football/college-football/standings'};
export const bundledCatalog=catalog;
const bounds={NFL:[20,64],NHL:[20,64],NCAAF:[100,250],NBA:[30,30],NCAAB:[300,420]};
function validateRows(rows,league) {
  if(!Array.isArray(rows)||rows.length<bounds[league][0]||rows.length>bounds[league][1])throw new Error('Incomplete team directory.');
  const clean=rows.map(team=>{
    const value=sanitizeFavorites([{provider:team.provider,league:team.league,id:team.id,name:team.name,code:team.code}])[0];
    if(value.league!==league)throw new Error('Wrong league in team directory.');
    return {...value,location:typeof team.location==='string'?team.location.slice(0,100):'',nickname:typeof team.nickname==='string'?team.nickname.slice(0,100):''};
  });
  if(new Set(clean.map(favoriteKey)).size!==clean.length)throw new Error('Duplicate team identities.');
  return clean;
}
export function normalizeDirectory(data,league) {
  if(!TEAM_LEAGUES.includes(league))throw new Error('Unsupported directory league.');
  let teams;
  if(league==='NCAAF') {
    // /teams ignores groups=80, and /groups truncates every group at 25.
    // The explicit FBS standings tree supplies its complete membership, independent of today's games.
    if(String(data?.id)!=='80'||data.name!=='FBS')throw new Error('Expected the FBS team directory.');
    const walk=(group,depth=0)=>depth>5?[]:[...(group.standings?.entries||[]).map(entry=>entry.team),...(group.children||[]).flatMap(child=>walk(child,depth+1))];
    teams=walk(data);
  } else {
    const leagueData=data?.sports?.[0]?.leagues?.[0];
    if(leagueData?.abbreviation!==(league==='NCAAB'?'NCAAM':league))throw new Error('Wrong league in team directory.');
    teams=(leagueData.teams||[]).map(entry=>entry.team);
  }
  return validateRows(teams.filter(team=>team&&team.isActive!==false&&team.isAllStar!==true).map(team=>({provider:'espn',league,id:String(team.id),name:team.displayName,code:team.abbreviation,location:team.location||team.shortDisplayName||'',nickname:team.name||''})),league);
}
export class TeamDirectory {
  constructor({dataDir,resource=null,now=()=>Date.now()}={}) {
    this.file=dataDir?path.join(dataDir,'team-directory.json'):null;this.resource=resource;this.now=now;this.pending=null;this.attempted=null;
    this.entries=new Map(TEAM_LEAGUES.map(league=>[league,{league,teams:validateRows(catalog.teams.filter(team=>team.league===league),league),status:'bundled',fetchedAt:catalog.capturedAt,error:null}]));
    this.ready=this.restore();
  }
  async restore() {
    if(!this.file)return;
    try {
      if((await stat(this.file)).size>524288)return;
      const body=await readFile(this.file,'utf8');if(Buffer.byteLength(body)>524288)return;
      const saved=JSON.parse(body);if(saved.version!==1||!Array.isArray(saved.sources)||saved.sources.length>TEAM_LEAGUES.length)return;
      for(const entry of saved.sources) {
        if(!TEAM_LEAGUES.includes(entry.league)||!Number.isFinite(Date.parse(entry.fetchedAt))||Date.parse(entry.fetchedAt)>this.now()+60000)continue;
        try{this.entries.set(entry.league,{league:entry.league,teams:validateRows(entry.teams,entry.league),status:'cached',fetchedAt:entry.fetchedAt,error:null});}catch{}
      }
    } catch { /* Missing/corrupt cache never prevents app startup or removes favorites. */ }
  }
  snapshot() {
    return {teams:[...this.entries.values()].flatMap(entry=>entry.teams),sources:[...this.entries.values()].map(({teams,...entry})=>({...entry,count:teams.length})),scope:catalog.scope};
  }
  async get() {
    await this.ready;
    if(!this.resource)return this.snapshot();
    if(this.pending)return this.pending;
    // Calls share one refresh. Failures retry no more than once every 15 minutes.
    if(this.attempted!==null&&this.now()-this.attempted<900000)return this.snapshot();
    const due=[...this.entries.values()].filter(entry=>entry.status==='bundled'||entry.error||this.now()-Date.parse(entry.fetchedAt)>=DIRECTORY_TTL);
    if(!due.length)return this.snapshot();
    this.attempted=this.now();
    this.pending=(async()=>{
      let changed=false;const deadline=Date.now()+9000;
      // Sequential requests keep host-level access-denial/rate-limit stops effective.
      for(const entry of due) {
        let error=null;
        try {
          const result=await this.resource(DIRECTORY_URLS[entry.league],DIRECTORY_TTL,{deadline,validate:data=>{try{normalizeDirectory(data,entry.league);return true;}catch{return false;}}});
          if(result.error||result.stale||!result.data)throw new Error(result.error||'Directory refresh unavailable.');
          const teams=normalizeDirectory(result.data,entry.league);
          if(teams.length<entry.teams.length)throw new Error('Incomplete or smaller directory; keeping saved teams.');
          this.entries.set(entry.league,{league:entry.league,teams,status:'current',fetchedAt:result.fetchedAt||new Date(this.now()).toISOString(),error:null});changed=true;
        } catch(e) {error=e.message;}
        if(error)this.entries.set(entry.league,{...entry,status:entry.status==='bundled'?'bundled':'cached',error});
      }
      if(changed&&this.file) {
        try {
          const sources=[...this.entries.values()].filter(entry=>entry.status!=='bundled').map(({league,teams,fetchedAt})=>({league,teams,fetchedAt}));
          await writeFile(this.file+'.tmp',JSON.stringify({version:1,sources}),{mode:0o600});await rename(this.file+'.tmp',this.file);
        } catch { /* Directory persistence is optional; current in-memory data stays usable. */ }
      }
      return this.snapshot();
    })().finally(()=>{this.pending=null;});
    return this.pending;
  }
}
