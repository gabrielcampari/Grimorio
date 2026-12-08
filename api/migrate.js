import { createHash, timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

export default async function migrate(req, res) {
  const send = (status, data) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); };
  const expected = process.env.GRIMORIO_IMPORT_TOKEN_HASH || '';
  const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const deadline = Number(process.env.GRIMORIO_IMPORT_DEADLINE);
  if (req.method !== 'POST' || !/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(token) || !deadline || Date.now() > deadline || !timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(expected,'hex'))) return send(404,{error:'Not found'});
  try {
    let body=req.body;
    if (body === undefined) {
      const chunks=[];let bytes=0;
      for await (const chunk of req) { bytes+=chunk.length;if(bytes>100000)return send(413,{error:'Payload too large'});chunks.push(chunk); }
      body=JSON.parse(Buffer.concat(chunks).toString());
    } else if (typeof body==='string' || Buffer.isBuffer(body)) body=JSON.parse(body.toString());
    if (!body || Buffer.byteLength(JSON.stringify(body))>100000) return send(400,{error:'Invalid payload'});
    const sql=neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
    const counts=data=>Object.fromEntries(['users','entries','folders','offers'].map(key=>[key,data[key]?.length||0]));
    if (body.action === 'cleanup-verification') {
      const ids=Array.isArray(body.userIds)?body.userIds:[];
      if (!ids.length || ids.length>2 || ids.some(id=>typeof id!=='string')) return send(400,{error:'Invalid test IDs'});
      for(let attempt=0;attempt<8;attempt++) {
        const [record]=await sql.query('SELECT revision,data FROM grimorio_state WHERE id=1',[]);
        const data=record.data;
        const users=data.users.filter(user=>ids.includes(user.id));
        if (users.some(user=>!/^grimorio-check-[a-f0-9]{24}@example\.invalid$/.test(user.email))) return send(403,{error:'Only temporary verification accounts can be removed'});
        for(const key of ['users','entries','folders','offers','sessions']) data[key]=(data[key]||[]).filter(item=>!ids.includes(key==='users'?item.id:item.userId));
        const changed=await sql.query('UPDATE grimorio_state SET data=$1::jsonb,revision=revision+1 WHERE id=1 AND revision=$2 RETURNING id',[JSON.stringify(data),record.revision]);
        if(changed.length)return send(200,{cleaned:true,counts:counts(data)});
      }
      return send(409,{error:'Retry cleanup'});
    }
    const source=body.state;
    if (!source || !['users','entries','offers','folders'].every(key=>Array.isArray(source[key])) || !source.users.length) return send(400,{error:'Invalid state'});
    const data={users:source.users,entries:source.entries,offers:source.offers,folders:source.folders,sessions:[],authAttempts:{}};
    const ids=new Set(data.users.map(user=>user.id));
    if (data.users.some(user=>typeof user.id!=='string'||!/^\w{128}$/.test(user.password)||typeof user.salt!=='string') || ['entries','folders','offers'].some(key=>data[key].some(item=>!ids.has(item.userId)))) return send(400,{error:'Invalid ownership or credentials'});
    const fingerprint=createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const [current]=await sql.query('SELECT data FROM grimorio_state WHERE id=1',[]);
    if(current?.data?.importReceipt === fingerprint)return send(200,{imported:true,alreadyImported:true,counts:counts(current.data)});
    data.importReceipt=fingerprint;
    const changed=await sql.query(`UPDATE grimorio_state SET data=$1::jsonb,revision=revision+1 WHERE id=1 AND data->'users'='[]'::jsonb AND data->'entries'='[]'::jsonb AND data->'offers'='[]'::jsonb AND data->'folders'='[]'::jsonb AND data->'sessions'='[]'::jsonb RETURNING id`,[JSON.stringify(data)]);
    if(!changed.length)return send(409,{error:'Destination is not empty; no existing data was replaced'});
    return send(200,{imported:true,counts:counts(data)});
  } catch { return send(500,{error:'Migration could not be completed; no credentials were logged'}); }
}
