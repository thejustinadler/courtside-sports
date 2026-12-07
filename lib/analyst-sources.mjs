// User-selected research shortlist. These are identity/context links, NOT feeds,
// licenses, verified historical scores, endorsements or seeded predictions.
const rows=[
  {id:'doug-burrell',name:'Doug Burrell',league:'NFL',outlet:'',kind:'person',url:'https://www.fantasynerds.com/nfl/picks/accuracy/1',linkLabel:'Tracker profile',note:'Third-party tracker context only. No historical record is imported.'},
  {id:'doug-reid',name:'Doug Reid',league:'NFL',outlet:'',kind:'person',url:'https://tally.site/doug-reid/nfl/all',linkLabel:'Tracker profile',note:'Third-party tracker context only. Check the original dated prediction before entering a pick.'},
  {id:'vinnie-iyer',name:'Vinnie Iyer',league:'NFL',outlet:'Sporting News',kind:'person',url:'https://www.sportingnews.com/us/nfl/news/nfl-picks-predictions-against-spread-week-17/3ecdb38d2014637a2ee2fa2c',linkLabel:'Attribution example (archived ATS article)',note:'Archived against-the-spread article verifies attribution only. It is not a current outright pick or a moneyline record.'},
  {id:'mma-jawn',name:'MMA JAWN',league:'UFC',outlet:'MMA JAWN',kind:'person',url:'https://www.youtube.com/channel/UCI0wIjjD8nWHZu8S84e1BSQ',linkLabel:'Creator channel',note:'Review the original dated video and exact winner selection. Third-party tracker samples disagree; no record is imported.'},
  {id:'mma-husky-hustler',name:'MMA Husky Hustler',league:'UFC',outlet:'MMA Husky Hustler',kind:'person',url:'https://www.youtube.com/channel/UCFjXgUzCT23D11yF4bcEl2g',linkLabel:'Creator channel',note:'Review the original dated video and exact winner selection. Tracker attribution errors were found; no record is imported.'},
  {id:'we-want-picks',name:'We Want Picks',league:'UFC',outlet:'We Want Picks',kind:'group',url:'https://wewantpicks.com/',linkLabel:'Official site',note:'Identify the actual contributor, such as Angelo Bodetti or Jacob Lines, from the original source. Never count the channel as an additional analyst.'},
];
export const analystSources=Object.freeze(rows.map(row=>Object.freeze({...row,permissionStatus:'unconfirmed',collection:'disabled',recordStatus:'not-imported'})));
const key=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const slug=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
// Canonicalize known people so aliases cannot double-count a vote. Custom
// identities remain available; the curator must still check attribution.
export function sourceAnalyst(raw,league){
  const candidate=analystSources.find(row=>row.id===raw.id)||analystSources.find(row=>key(row.name)===key(raw.name));
  const wwp=key(raw.outlet)==='wewantpicks'||key(raw.name)==='wewantpicks'||raw.id==='we-want-picks'||raw.id.startsWith('we-want-picks:');
  if(wwp){
    const name=String(raw.name||'').trim(),person=slug(name);
    if(league!=='UFC'||!person||['wewantpicks','wwp','channel','team','consensus','unknown','host','contributor'].includes(key(name)))return null;
    return {id:`we-want-picks:${person}`,name,outlet:'We Want Picks'};
  }
  if(candidate){
    if(candidate.league!==league||candidate.kind!=='person'||key(candidate.name)!==key(raw.name))return null;
    return {id:candidate.id,name:candidate.name,outlet:raw.outlet.trim()};
  }
  return {id:raw.id,name:raw.name.trim(),outlet:raw.outlet.trim()};
}
