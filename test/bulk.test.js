import test from 'node:test';
import assert from 'node:assert/strict';
import {bulkEntries} from '../server/bulk.js';
import {bindLongPress} from '../public/selection-gesture.js';
test('operações em lote preservam variantes/ofertas e não permitem acesso entre contas',async()=>{
 let state={entries:[{id:'a',userId:'one',list:'buy',quantity:2,name:'Trono Errante',language:'pt',finish:'Foil',category:'Ramp',colorTags:[{label:'Buy',color:'#0066ff'}]},{id:'b',userId:'one',list:'buy',quantity:1,name:'Sol Ring'},{id:'foreign',userId:'two',list:'buy',quantity:1,name:'Secret'}],folders:[{id:'wish',userId:'one',list:'wish',name:'Wishlist'}],offers:[{id:'offer',userId:'one',entryId:'a',price:71.25}]};
 const store={mutate:async fn=>{const next=structuredClone(state),result=fn(next);state=next;return result;}};
 const before=structuredClone(state);
 await assert.rejects(bulkEntries(store,'one',{ids:['a','foreign'],action:'delete'}),{status:404});assert.deepEqual(state,before);
 await assert.rejects(bulkEntries(store,'one',{ids:['a','b'],action:'folder',folderId:'wish'}),{status:404});assert.deepEqual(state,before);
 const result=await bulkEntries(store,'one',{ids:['a','b'],action:'copy',list:'wish',folderId:'wish'});assert.equal(result.count,2);assert.equal(state.entries.length,5);assert.equal(state.entries.find(e=>e.id==='a').list,'buy');assert.equal(state.offers.length,2);
 const copied=state.entries.find(e=>e.list==='wish'&&e.name==='Trono Errante');assert.equal(copied.finish,'Foil');assert.deepEqual(copied.colorTags,before.entries[0].colorTags);
 await bulkEntries(store,'one',{ids:['a','b'],action:'folder',newFolderName:'Krenko'});assert.equal(state.entries[0].folderId,state.entries[1].folderId);
 await bulkEntries(store,'one',{ids:['a','b'],action:'buy',newFolderName:'Coleção'});assert.equal(state.entries[0].list,'collection');assert.equal(state.entries[0].quantity,2);assert.equal(state.folders.find(f=>f.id===state.entries[0].folderId).list,'collection');assert.equal(state.offers.find(o=>o.entryId==='a').price,71.25);
 await assert.rejects(bulkEntries(store,'one',{ids:['a'],action:'buy'}),{status:400});
 await bulkEntries(store,'one',{ids:['a','b'],action:'delete'});assert.equal(state.entries.some(e=>e.id==='foreign'),true);assert.equal(state.offers.some(o=>o.entryId==='a'),false);assert.equal(state.entries.filter(e=>e.list==='wish').length,2);
 await assert.rejects(bulkEntries(store,'one',{ids:Array(201).fill('a'),action:'delete'}),{status:400});
});
test('segurar no celular seleciona; arrastar, soltar e cancelar preservam rolagem',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 class Area extends EventTarget {closest(){return {dataset:{entryId:'card'}};}}
 const area=new Area(),selected=[];bindLongPress(area,id=>selected.push(id));
 function send(type,props={}){const event=new Event(type);Object.assign(event,{pointerType:'touch',clientX:10,clientY:10,...props});area.dispatchEvent(event);}
 send('pointerdown');t.mock.timers.tick(499);assert.equal(selected.length,0);t.mock.timers.tick(1);assert.deepEqual(selected,['card']);
 send('pointerdown');send('pointermove',{clientY:40});t.mock.timers.tick(600);assert.equal(selected.length,1);
 for(const type of ['pointerup','pointercancel','pointerleave']){send('pointerdown');send(type);t.mock.timers.tick(600);assert.equal(selected.length,1);}
 send('pointerdown',{pointerType:'mouse'});t.mock.timers.tick(600);assert.equal(selected.length,1);
});
