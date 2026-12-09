import test from 'node:test';
import assert from 'node:assert/strict';
import {createCardSearch,nameScore} from '../server/card-search.js';
const pt={id:'pt',name:'Roaming Throne',printed_name:'Trono Errante',lang:'pt',set_name:'Lost Caverns',collector_number:'258',image_uris:{normal:'https://cards.scryfall.io/test.jpg'}};
const en={...pt,id:'en',name:'Krenko, Mob Boss',printed_name:undefined,lang:'en'};
test('busca inclui português, preserva idioma e cache sem depender da grafia acentuada',async()=>{
 let calls=0;const search=createCardSearch({pause:async()=>{},fetchImpl:async url=>{calls++;assert.match(decodeURIComponent(url),/lang:pt or lang:en/);return {ok:true,status:200,json:async()=>({data:[pt]})};}});
 const cards=await search('Trono Errante');assert.equal(cards[0].name,'Trono Errante');assert.equal(cards[0].englishName,'Roaming Throne');assert.equal(cards[0].language,'pt');assert.equal(cards[0].approximate,false);await search('TRÔNO ERRANTE');assert.equal(calls,1);
});
test('typos em português e transposição em inglês produzem sugestões explícitas',async()=>{
 const search=createCardSearch({pause:async()=>{},fetchImpl:async raw=>{const u=new URL(raw),q=u.searchParams.get('q');let data;
 if(u.pathname==='/catalog/card-names')data={data:['Krenko, Mob Boss','Completely Unrelated']};
 else if(u.pathname==='/cards/named')data=en;
 else data={data:q.endsWith('name:"trono"')?[pt]:[]};
 return {status:200,ok:true,json:async()=>data};}});
 assert.equal((await search('Trono erante'))[0].name,'Trono Errante');const cards=await search('krneko');assert.equal(cards[0].englishName,'Krenko, Mob Boss');assert.equal(cards[0].approximate,true);assert.ok(nameScore('krneko','Krenko, Mob Boss')>.8);assert.ok(nameScore('sol ring','Trono Errante')<.64);
});
test('falhas externas não viram resultados vazios em cache',async()=>{
 let fail=true;const search=createCardSearch({pause:async()=>{},fetchImpl:async()=>({status:fail?503:200,ok:!fail,json:async()=>({data:[pt]})})});await assert.rejects(search('trono'),{status:502});fail=false;assert.equal((await search('trono')).length,1);
});
