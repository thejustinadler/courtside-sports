// Explicit ISO 3166-1 alpha-2 codes only. Country labels are never rewritten.
const codes='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const names=new Map();
const flag=code=>[...code].map(c=>String.fromCodePoint(0x1f1e6+c.charCodeAt(0)-65)).join('');
const normalize=s=>s.normalize('NFKC').trim().toLocaleLowerCase('en').replace(/\s+/g,' ');
const english=new Intl.DisplayNames(['en'],{type:'region'});
for(const code of codes){names.set(normalize(english.of(code)),flag(code));names.set(code.toLowerCase(),flag(code));}
for(const [name,code] of Object.entries({'USA':'US','U.S.A.':'US','U.S.':'US','United States of America':'US','UK':'GB','U.K.':'GB','Great Britain':'GB','Russian Federation':'RU','Czech Republic':'CZ','Republic of Korea':'KR','Korea, South':'KR','Korea, North':'KP','Democratic Republic of the Congo':'CD','Republic of the Congo':'CG','Cote d’Ivoire':'CI','Cote d\'Ivoire':'CI','Ivory Coast':'CI','Türkiye':'TR','Viet Nam':'VN','UAE':'AE'}))names.set(normalize(name),flag(code));
// Ambiguous labels are not guessed. UK constituent names do not imply GB/IE.
for(const name of ['Congo','Korea','England','Scotland','Wales','Northern Ireland','Ireland (UK)'])names.delete(normalize(name));
export function countryFlag(country){return typeof country==='string'?names.get(normalize(country))||'':'';}
export function countryWithFlag(country){const prefix=countryFlag(country);return prefix?`${prefix} ${country}`:country;}

// Live identity omits unknown values and expands verified ISO codes to names.
export function verifiedCountryLabel(country){
 if(typeof country!=='string'||!countryFlag(country))return '';
 const value=country.trim();return /^[A-Za-z]{2}$/.test(value)?english.of(value.toUpperCase()):value;
}
