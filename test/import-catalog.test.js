import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {createImportResolver,applyResolutions} from '../server/import-catalog.js';import {parseList} from '../public/list-transfer.js';import {createApp} from '../server/index.js';
const en={id:'11111111-1111-4111-8111-111111111111',name:'Avenger of Zendikar',lang:'en',set:'wwk',set_name:'Worldwake',collector_number:'96',finishes:['nonfoil','foil'],image_uris:{normal:'https://cards.scryfall.io/normal/avenger.jpg'}};
const pt={...en,id:'22222222-2222-4222-8222-222222222222',lang:'pt',printed_name:'Vingador de Zendikar'};
function fixtureResolver(){return createImportResolver({pause:async()=>{},fetchImpl:async url=>({ok:true,status:200,json:async()=>({data:url.includes(encodeURIComponent('Vingador'))?[pt]:[en]})})});}
test('importação resolve nomes exatos nos dois idiomas e marca edição de referência',async()=>{
 const resolve=fixtureResolver();const originals=parseList('1 Avenger of Zendikar\n2 Vingador de Zendikar').cards;const output=await resolve(originals);
 assert.equal(output[0].image,en.image_uris.normal);assert.equal(output[0].set,'Worldwake · 96');assert.equal(output[0].referencePrinting,true);assert.equal(output[1].language,'pt');assert.equal(output[1].quantity,2);
 const applied=applyResolutions({cards:originals},output).cards;assert.equal(applied[0].catalogId,en.id);assert.equal(applied[1].name,'Vingador de Zendikar');
 const wrong=await resolve(parseList('1 Avenger of Zendikar (cmm) 123\n1 Totally different card').cards);assert.equal(wrong[0].catalogStatus,'unresolved');assert.equal(wrong[0].set,'cmm · 123');assert.equal(wrong[1].image,'');
 const specified=await resolve(parseList('1 Avenger of Zendikar (wwk) 96 *F* {en}').cards);assert.equal(specified[0].referencePrinting,false);assert.equal(specified[0].finish,'Foil');
 await assert.rejects(resolve(Array(9).fill(originals[0])),{status:400});
 const unavailable=createImportResolver({pause:async()=>{},fetchImpl:async()=>{throw Error('offline');}});assert.equal((await unavailable([originals[0]]))[0].catalogStatus,'unavailable');
 assert.throws(()=>applyResolutions({cards:originals},[{...output[0],quantity:99},output[1]]),{status:400});
});
test('lista Szarel do usuário mantém os 50 registros e quantidades',async()=>{
 const text=await readFile(new URL('./fixtures/szarel-import.txt',import.meta.url),'utf8');const parsed=parseList(text);assert.equal(parsed.cards.length,50);assert.equal(parsed.copies,50);assert.equal(parsed.errors.length,0);assert.equal(parsed.cards[0].name,'Avenger of Zendikar');assert.equal(parsed.cards[49].name,'Twisted Landscape');
});
test('API resolve, salva imagens/edições e repara registros existentes com isolamento',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'grimorio-catalog-'));const server=await createApp({dataFile:path.join(dir,'db.json'),importResolver:fixtureResolver()});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});});
 async function call(route,body,cookie,method='POST'){const r=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},...(method==='GET'?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
 const signup=async email=>(await call('/api/register',{name:'Catalog test',email,password:'test-catalog-password'})).cookie;const a=await signup('a@catalog.test'),b=await signup('b@catalog.test');
 const request={text:'2 Avenger of Zendikar',game:'Magic',format:'text',list:'buy',mode:'separate',batchId:randomUUID()};
 const preview=(await call('/api/import/preview',request,a)).body;assert.equal((await call('/api/import/resolve',{cards:preview.cards})).status,401);
 const resolution=(await call('/api/import/resolve',{cards:preview.cards},a)).body;
 assert.equal((await call('/api/import',{...request,resolvedCards:resolution.cards},a)).status,201);
 let data=(await call('/api/data',null,a,'GET')).body;assert.equal(data.entries[0].image,en.image_uris.normal);assert.equal(data.entries[0].referencePrinting,true);
 const legacy=(await call('/api/entries',{name:'Avenger of Zendikar',game:'Magic',quantity:3,list:'buy',notes:'Preservar'},a)).body.entry;
 await call('/api/entries/'+legacy.id+'/offers',{store:'Loja',price:25,stock:1},a);
 assert.equal((await call('/api/entries/resolve',{ids:[legacy.id]},b)).status,404);
 assert.equal((await call('/api/entries/resolve',{ids:[legacy.id]},a)).body.updated,1);
 data=(await call('/api/data',null,a,'GET')).body;const fixed=data.entries.find(e=>e.id===legacy.id);assert.equal(data.entries.length,2);assert.equal(fixed.quantity,3);assert.equal(fixed.notes,'Preservar');assert.equal(fixed.image,en.image_uris.normal);assert.equal(data.offers.length,1);
 assert.equal((await call('/api/entries/resolve',{ids:[legacy.id]},a)).body.updated,0);
});
