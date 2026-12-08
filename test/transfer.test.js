import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseList, exportList } from '../public/list-transfer.js';
import { createApp } from '../server/index.js';

test('Archidekt: quantidade, edição, número, foil, idioma, categoria e color tags', () => {
  const result = parseList('1x Example Card (set) 123 *F* [Example category] ^Buy,#0066ff^\n2 Sol Ring\nSideboard\n1 Fire // Ice (mh2) 290 {pt}');
  assert.equal(result.errors.length, 0); assert.equal(result.copies, 4);
  assert.deepEqual({ ...result.cards[0] }, { name:'Example Card', quantity:1, set:'set · 123', setCode:'set', setName:'', collectorNumber:'123', finish:'Foil', language:'Qualquer', condition:'NM', category:'Example category', colorTags:[{label:'Buy',color:'#0066ff'}], game:'Magic', catalogId:'', image:'', notes:'', priority:'normal',target:null,line:1 });
  assert.equal(result.cards[2].name, 'Fire // Ice'); assert.equal(result.cards[2].category, 'Sideboard'); assert.equal(result.cards[2].language, 'pt');
  const text = exportList(result.cards, 'text'); const restored = parseList(text, 'text');
  assert.deepEqual(restored.cards.map(({line,...c})=>c), result.cards.map(({line,...c})=>c));
});
test('ManaBox CSV, TSV e planilha pt-BR preservam nomes, aspas e acabamento', () => {
  const csv='Name,Set code,Set name,Collector number,Foil,Quantity,Condition,Language\r\n"Krenko, Mob Boss",m13,Magic 2013,138,foil,2,near_mint,Portuguese\r\n"The ""Big"" Card",cmm,Commander Masters,7,etched,1,lightly_played,en';
  const parsed=parseList(csv); assert.equal(parsed.errors.length,0); assert.equal(parsed.cards[0].name,'Krenko, Mob Boss'); assert.equal(parsed.cards[0].language,'pt'); assert.equal(parsed.cards[1].finish,'Foil gravado'); assert.equal(parsed.cards[1].condition,'SP');
  const restored=parseList(exportList(parsed.cards,'csv'));
  assert.deepEqual(restored.cards.map(({line,...c})=>c),parsed.cards.map(({line,...c})=>c));
  const br=parseList('Quantidade;Nome;Edição;Número;Foil;Idioma\n3;Sol Ring;cmm;410;não;pt'); assert.equal(br.cards[0].quantity,3); assert.equal(br.cards[0].collectorNumber,'410');
  assert.equal(parseList('Name\tQuantity\nSol Ring\t2').cards[0].quantity,2);
});
test('erros explícitos, limites e CSV seguro', () => {
  const parsed=parseList('0 Sol Ring\n1 Good Card\nhttps://ligamagic.com.br/deck\ntexto desconhecido'); assert.equal(parsed.cards.length,1); assert.deepEqual(parsed.errors.map(e=>e.line),[1,3,4]);
  assert.throws(()=>parseList('Name,Quantity\n"Unclosed,1'),/aspas/);
  assert.throws(()=>parseList('1 Sol Ring\n'.repeat(1001)),/1000/);
  assert.throws(()=>parseList('x'.repeat(700001)),/limite/);
  assert.match(exportList([{name:'=HYPERLINK("https://x")',quantity:1}], 'csv'),/"'=HYPERLINK/);
  const card=parseList(JSON.stringify([{name:'Sol Ring',quantity:1,id:'forged',userId:'other',image:'https://evil.test/image',colorTags:[{label:'Tag',color:'red;evil'}]}]),'json').cards[0];
  assert.equal(card.id,undefined);assert.equal(card.userId,undefined);assert.equal(card.image,'');assert.equal(card.colorTags[0].color,'');
});
test('importação transacional: prévia, consentimento para erros, destino privado, repetição e persistência', async t => {
  const dir=await mkdtemp(path.join(os.tmpdir(),'grimorio-transfer-')), file=path.join(dir,'db.json');
  let server=await createApp({dataFile:file}); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let base='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});});
  async function call(route,body,cookie,method='POST') {const r=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},...(method==='GET'?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
  const signup=async email=>(await call('/api/register',{name:'Importer',email,password:'test-import-password'})).cookie;
  const a=await signup('a@import.test'), b=await signup('b@import.test');
  const data={text:'2x Krenko (m13) 138 *F* {pt} [Commander] ^Buy,#0066ff^\ninvalid line',format:'archidekt',game:'Magic',list:'wish',mode:'separate',batchId:randomUUID(),newFolderName:'Krenko'};
  assert.equal((await call('/api/import/preview',data)).status,401);
  assert.equal((await call('/api/import/preview',data,a)).body.cards.length,1);
  assert.equal((await call('/api/data',null,a,'GET')).body.entries.length,0);
  assert.equal((await call('/api/import',data,a)).status,400);
  assert.equal((await call('/api/data',null,a,'GET')).body.folders.length,0);
  const result=await call('/api/import',{...data,skipInvalid:true},a);assert.equal(result.status,201);assert.equal(result.body.copies,2);
  assert.equal((await call('/api/import',{...data,skipInvalid:true},a)).body.duplicate,true);
  let state=(await call('/api/data',null,a,'GET')).body;const folder=state.folders[0];assert.equal(folder.list,'wish');assert.equal(state.entries[0].category,'Commander');assert.equal(state.entries[0].colorTags[0].color,'#0066ff');
  const valid={...data,text:'1 Sol Ring',batchId:randomUUID(),newFolderName:undefined,folderId:folder.id};
  assert.equal((await call('/api/import',valid,b)).status,404);
  assert.equal((await call('/api/import',{...valid,list:'buy'},a)).status,404);
  assert.equal((await call('/api/data',null,b,'GET')).body.entries.length,0);
  const merge={...data,text:'2x Krenko (m13) 138 *F* {pt} [Commander] ^Buy,#0066ff^',newFolderName:undefined,folderId:folder.id,mode:'merge',batchId:randomUUID()};
  assert.equal((await call('/api/import',merge,a)).body.merged,1);
  assert.equal((await call('/api/import',{...data,skipInvalid:true},a)).body.duplicate,true);
  state=(await call('/api/data',null,a,'GET')).body;assert.equal(state.entries[0].quantity,4);
  const tooMany={...merge,text:'9999x Krenko (m13) 138 *F* {pt} [Commander] ^Buy,#0066ff^',batchId:randomUUID()};assert.equal((await call('/api/import',tooMany,a)).status,400);
  assert.equal((await call('/api/data',null,a,'GET')).body.entries[0].quantity,4);
  await new Promise(resolve=>server.close(resolve));server=await createApp({dataFile:file});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  assert.equal((await call('/api/data',null,a,'GET')).body.entries[0].quantity,4);
  assert.equal((await fetch(base+'/list-transfer.js')).status,200);
});
