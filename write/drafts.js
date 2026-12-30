const database=new Promise((resolve,reject)=>{
  const req=indexedDB.open('swan-writer',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('drafts',{keyPath:'id'});
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});
export async function draftsDB(method,value){
  const db=await database;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',method==='getAll'?'readonly':'readwrite');
    const req=tx.objectStore('drafts')[method](value);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(Error('保存失败，请导出草稿备份'));
  });
}
