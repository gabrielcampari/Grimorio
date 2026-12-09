import {randomUUID} from 'node:crypto';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export async function bulkEntries(store,userId,body) {
  if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>200||body.ids.some(id=>typeof id!=='string'))fail(400,'Selecione entre 1 e 200 cartas.');
  const ids=new Set(body.ids);
  if(!['folder','copy','move','buy','delete'].includes(body.action))fail(400,'Ação inválida.');
  return store.mutate(db=>{
    const cards=[...ids].map(id=>db.entries.find(e=>e.id===id&&e.userId===userId));
    if(cards.some(e=>!e))fail(404,'Uma das cartas não está mais disponível. Atualize a lista.');
    const sourceList=cards[0].list;
    if(cards.some(e=>e.list!==sourceList))fail(400,'Selecione cartas de uma mesma aba.');
    let list=body.action==='buy'?'collection':body.action==='folder'?sourceList:body.list;
    if(body.action!=='delete'&&!['buy','wish','collection'].includes(list))fail(400,'Escolha a lista de destino.');
    if(['copy','move'].includes(body.action)&&list===sourceList)fail(400,'Escolha outra lista ou use Organizar em pasta.');
    if(body.action==='buy'&&sourceList==='collection')fail(400,'Estas cartas já estão na coleção.');
    let folderId=body.folderId||null;
    if(body.action!=='delete') {
      if(body.newFolderName!==undefined) {
        const name=typeof body.newFolderName==='string'?body.newFolderName.trim():'';
        if(!name||name.length>80)fail(400,'Informe um nome de pasta com até 80 caracteres.');
        if(db.folders.some(f=>f.userId===userId&&f.list===list&&f.name.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR')))fail(409,'Essa pasta já existe. Escolha-a como destino.');
        folderId=randomUUID();db.folders.push({id:folderId,userId,list,name,banner:null,createdAt:new Date().toISOString()});
      } else if(folderId&&!db.folders.some(f=>f.id===folderId&&f.userId===userId&&f.list===list))fail(404,'Pasta não encontrada nesta lista.');
    }
    if(body.action==='delete') {
      db.entries=db.entries.filter(e=>!(e.userId===userId&&ids.has(e.id)));
      db.offers=db.offers.filter(o=>!(o.userId===userId&&ids.has(o.entryId)));
    } else for(const card of cards) {
      if(body.action==='copy') {
        const copy={...card,id:randomUUID(),list,folderId,createdAt:new Date().toISOString()};delete copy.importBatch;
        db.entries.push(copy);
        for(const offer of db.offers.filter(o=>o.userId===userId&&o.entryId===card.id))db.offers.push({...offer,id:randomUUID(),entryId:copy.id});
      } else {card.list=list;card.folderId=folderId;}
    }
    return {count:cards.length,copies:cards.reduce((sum,e)=>sum+e.quantity,0)};
  });
}
