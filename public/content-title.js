// Presentation only: never rewrite stored dataset titles, category keys or IDs.
const acronyms=new Set(['NFL','NHL','NCAAF','NCAAB','NCAA','UFC','TBRB','CFP','FBS','FCS','AFC','NFC','NBA','MLB','MLS','WNBA','ESPN','SV','TD','QBR','QB','RB','WR','TE','YDS','GAA','PPG','OT','PTS','USA']);
const minor=new Set(['a','an','and','as','at','but','by','for','in','nor','of','on','or','per','the','to','via','vs']);
export function formatContentTitle(value){
 const text=String(value??''),words=[...text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)?/g)];let index=0;
 return text.replace(/[A-Za-z]+(?:['’][A-Za-z]+)?/g,word=>{
  const upper=word.toUpperCase(),lower=word.toLowerCase(),position=index++;
  if(acronyms.has(upper))return upper;
  if(position>0&&position<words.length-1&&minor.has(lower))return lower;
  return lower[0].toUpperCase()+lower.slice(1);
 });
}
