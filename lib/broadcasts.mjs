// Only actual provider artwork, never guessed network logos or remote user URLs.
export function safeBroadcastLogo(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === 'a.espncdn.com' && !u.port && !u.username && !u.password && !u.search && !u.hash &&
      /^\/guid\/[a-f0-9-]{36}\/logos\/[a-z0-9_-]+\.(?:png|svg|webp)$/i.test(u.pathname) ? u.href : null;
  } catch { return null; }
}
const text = value => typeof value === 'string' ? value.trim().slice(0,100) : '';
const us = value => /^(us|usa|united states)$/i.test(text(value));
const nationalUS = /^(ABC|CBS|FOX|NBC|ESPN(?:2|U|NEWS|\+)?|ESPN Deportes|FS[12]|FOX Deportes|NFL (?:Net|Network)|NHL (?:Net|Network)|NBA TV|TNT|TBS|truTV|USA(?: Network)?|Peacock|Paramount\+|Prime Video|Amazon Prime Video|Netflix|Disney\+|Hulu|SEC Network|ACC Network|Big Ten Network|BTN|The CW)$/i;
export function normalizeBroadcasts(competition = {}) {
  const rows = [], geo = Array.isArray(competition.geoBroadcasts) ? competition.geoBroadcasts : [];
  const add = (name, market, type, media = {}) => {
    name = text(name); if (!name || /radio|sirius|\b(?:AM|FM)\b/i.test(name)) return;
    market = /^national$/i.test(text(market)) ? 'national' : 'regional';
    rows.push({name,label:name+(market === 'regional' ? ' (regional)' : ''),market,region:'us',type,
      logo:safeBroadcastLogo(media.logo?.href || media.logo),
      darkLogo:safeBroadcastLogo(media.darkLogo?.href || media.darkLogo)});
  };
  for (const b of geo) {
    if (!b || typeof b !== 'object') continue;
    const type = text(b.type?.shortName);
    if (!us(b.region) || !/^(TV|Streaming)$/i.test(type)) continue;
    add(b.media?.shortName || b.media?.name, b.market?.type, /^streaming$/i.test(type) ? 'streaming' : 'tv', b.media);
  }
  // Geo entries are authoritative, even when every entry is outside the US.
  // Legacy rows lack geography/type: only recognize established US national
  // services, or rows explicitly marked US TV/streaming. Unknown is not US.
  if (!geo.length) for (const b of Array.isArray(competition.broadcasts) ? competition.broadcasts : []) {
    if (!b || typeof b !== 'object') continue;
    const region = b.region, type = text(b.type?.shortName || b.type);
    if ((region && !us(region)) || (type && !/^(TV|Streaming)$/i.test(type))) continue;
    for (const name of Array.isArray(b.names) ? b.names : []) {
      if (!(us(region) && /^(TV|Streaming)$/i.test(type)) && !nationalUS.test(text(name))) continue;
      add(name, b.market?.type || b.market, /^streaming$/i.test(type) || /\+|Peacock|Prime Video|Netflix|Hulu/i.test(name) ? 'streaming' : 'tv', b.media);
    }
  }
  rows.sort((a,b) => (a.market === 'national' ? 0 : 1)-(b.market === 'national' ? 0 : 1));
  const unique = new Map();
  for (const row of rows) {
    const key = row.name.toLowerCase(), previous = unique.get(key);
    if (!previous) unique.set(key,row);
    else { previous.logo ||= row.logo; previous.darkLogo ||= row.darkLogo; }
  }
  return [...unique.values()];
}
