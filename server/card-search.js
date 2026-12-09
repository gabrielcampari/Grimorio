export const normalizeName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function distance(a, b) {
  const rows = Array.from({length:a.length + 1}, (_, i) => [i]);
  for (let j=0;j<=b.length;j++) rows[0][j]=j;
  for (let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) {
    rows[i][j]=Math.min(rows[i-1][j]+1,rows[i][j-1]+1,rows[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]) rows[i][j]=Math.min(rows[i][j],rows[i-2][j-2]+1);
  }
  return rows[a.length][b.length];
}
export function nameScore(query, name) {
  const q=normalizeName(query), n=normalizeName(name); if (!q || !n) return 0;
  if(q===n)return 1; if(n.includes(q))return .98;
  const words=n.split(' '), tokens=q.split(' ').filter(w=>w.length>2);
  if(!tokens.length)return 0;
  return tokens.reduce((sum,token)=>sum+Math.max(...words.map(word=>word.startsWith(token)? .95 : token.length<4?0:1-distance(token,word)/Math.max(token.length,word.length))),0)/tokens.length;
}
function mapCard(c, query, approximate=false) {
  const printed=c.printed_name || c.card_faces?.map(face=>face.printed_name || face.name).join(' // ') || c.name;
  return {catalogId:c.id,bannerImage:c.image_uris?.art_crop||c.card_faces?.[0]?.image_uris?.art_crop||'',name:printed,englishName:c.name,game:'Magic',set:`${c.set_name} · ${c.collector_number}`,language:c.lang,image:c.image_uris?.normal||c.card_faces?.[0]?.image_uris?.normal||'',approximate,score:Math.max(nameScore(query,printed),nameScore(query,c.name))};
}
export function createCardSearch({fetchImpl=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
  const cache=new Map(),pending=new Map(); let queue=Promise.resolve(),last=0,catalog;
  async function request(path, deadline) {
    const job=queue.then(async()=>{
      await pause(Math.max(0,120-(Date.now()-last))); if(Date.now()>deadline)return null;last=Date.now();
      const r=await fetchImpl('https://api.scryfall.com'+path,{headers:{'User-Agent':'GrimorioTCG/0.1 (collection organizer)',Accept:'application/json'},signal:AbortSignal.timeout(Math.max(1,Math.min(7000,deadline-Date.now())))});
      if(r.status===404)return null;
      if(!r.ok)throw Object.assign(new Error('O catálogo está indisponível. Tente novamente em instantes.'),{status:502});
      return r.json();
    }); queue=job.catch(()=>{});return job;
  }
  return async function search(query) {
    query=String(query).trim().slice(0,160);const key=normalizeName(query);if(key.length<2)return [];
    if(cache.has(key)&&Date.now()-cache.get(key).at<86400000)return cache.get(key).cards;
    if(pending.has(key))return pending.get(key);
    const job=(async()=>{
      const deadline=Date.now()+22000, literal=query.replace(/["\\]/g,' ');
      const search=async expression=>(await request('/cards/search?unique=cards&include_multilingual=true&q='+encodeURIComponent(expression),deadline))?.data || [];
      const direct=await search('(lang:pt or lang:en) name:"'+literal+'"');
      let raw=direct,approximate=false;
      if(!raw.length) {
        approximate=true;
        const tokens=[...new Set(key.split(' ').filter(w=>w.length>=4))].sort((a,b)=>b.length-a.length).slice(0,2);
        for(const token of tokens) raw.push(...await search('(lang:pt or lang:en) name:"'+token+'"'));
        if(!raw.some(c=>Math.max(nameScore(query,c.printed_name),nameScore(query,c.name))>=.75)&&tokens.length) {
          raw.push(...await search('(lang:pt or lang:en) name:"'+tokens[0].slice(0,3)+'"'));
        }
        if(!catalog) catalog=request('/catalog/card-names',deadline).then(data=>data?.data||[]).catch(error=>{catalog=null;throw error;});
        const names=(await catalog).map(name=>({name,score:nameScore(query,name)})).filter(c=>c.score>=.7).sort((a,b)=>b.score-a.score||a.name.length-b.name.length).slice(0,3);
        for(const {name} of names) {const card=await request('/cards/named?exact='+encodeURIComponent(name),deadline);if(card)raw.push(card);}
      }
      const cards=[...new Map(raw.map(c=>[c.id,mapCard(c,query,approximate)])).values()].filter(c=>!approximate||c.score>=.64).sort((a,b)=>b.score-a.score||(a.language==='pt'?-1:0)-(b.language==='pt'?-1:0)||a.name.localeCompare(b.name)).slice(0,24);
      if(cache.size>=200)cache.delete(cache.keys().next().value);cache.set(key,{at:Date.now(),cards});return cards;
    })();pending.set(key,job);try{return await job;}finally{pending.delete(key);}
  };
}
