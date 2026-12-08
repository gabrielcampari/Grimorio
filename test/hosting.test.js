import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { createRequestHandler } from '../server/index.js';
import { openStore } from '../server/store.js';

test('hospedagem exige banco persistente e aceita body já convertido pela Vercel', async t => {
  await assert.rejects(createRequestHandler({hosted:true,databaseURL:''}), /DATABASE_URL/);
  const dir=await mkdtemp(path.join(os.tmpdir(),'grimorio-hosting-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'db.json');
  const handler=await createRequestHandler({hosted:true,store:await openStore(file)});
  const req=Readable.from([]);
  Object.assign(req,{url:'/api/register',method:'POST',headers:{host:'grimorio.example','content-type':'application/json',origin:'https://grimorio.example','x-forwarded-for':'192.0.2.10'},body:{name:'Teste',email:'hosted@example.com',password:'hosted-test-password'}});
  const headers={}; let body,code;
  const res={setHeader:(k,v)=>{headers[k.toLowerCase()]=v;},writeHead:(status,values)=>{code=status;for(const[k,v]of Object.entries(values))headers[k.toLowerCase()]=v;},end:value=>{body=JSON.parse(value);}};
  await handler(req,res);
  assert.equal(code,200); assert.equal(body.user.email,'hosted@example.com');
  assert.match(headers['set-cookie'],/HttpOnly/);assert.match(headers['set-cookie'],/SameSite=Lax/);assert.match(headers['set-cookie'],/; Secure/);
  assert.equal(JSON.stringify(body).includes('password'),false);
  const stored=JSON.parse(await readFile(file,'utf8'));
  assert.equal(stored.users.length,1);
  assert.equal(JSON.stringify(stored.authAttempts).includes('192.0.2.10'),false);
  const other=await createRequestHandler({hosted:true,store:await openStore(file)});
  for(let i=0;i<24;i++) {
    const attempt=Readable.from([]);Object.assign(attempt,{url:'/api/login',method:'POST',headers:req.headers,body:{...req.body,password:'wrong-password-123'}});
    await other(attempt,res);
    assert.equal(code,401);
  }
  const limited=Readable.from([]);Object.assign(limited,{url:'/api/login',method:'POST',headers:req.headers,body:req.body});
  const restarted=await createRequestHandler({hosted:true,store:await openStore(file)});
  await restarted(limited,res);assert.equal(code,429);
});
