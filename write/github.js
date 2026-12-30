const repo='/repos/SwanLight/SwanLight.github.io';
const folder=repo+'/contents/_data/stories';
let key='';
async function call(path,method='GET',data){
  const res=await fetch('https://api.github.com'+path,{
    method,cache:'no-store',redirect:'error',credentials:'omit',
    headers:{Authorization:'Bearer '+key,Accept:'application/vnd.github+json','Content-Type':'application/json'},
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(45000)
  });
  if(!res.ok)throw Error(({401:'授权已失效，请重新连接',403:'请检查仓库写权限或 GitHub 请求额度',409:'线上版本已变动，请重新载入',422:'提交冲突，请刷新已发布列表'})[res.status]||'GitHub 请求失败 '+res.status);
  return res.json();
}
export function disconnect(){key=''}
export async function connect(token){
  key=token;
  try{
    if((await call('/user')).id!==158135648)throw Error('仅限 SwanLight 本人');
    if(!(await call(repo)).permissions?.push)throw Error('请检查主页仓库的写入权限');
    return await list();
  }catch(error){disconnect();throw error}
}
function encode(value){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  let str='';
  for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
}
export async function list(){
  const entries=(await call(folder+'?ref=main')).filter(f=>f.name.endsWith('.json'));
  const meta=await fetch('/content/stories.json',{cache:'no-store'}).then(r=>r.json()).catch(()=>[]);
  return entries.map(f=>{
    const id=f.name.slice(0,-5),post=meta.find(p=>p.id===id);
    return {id,sha:f.sha,title:post?.title||'新文章 · 等待主页更新',date:post?.date||'',section:post?.section||''};
  }).sort((a,b)=>b.date.localeCompare(a.date));
}
export async function read(entry){
  const blob=await call(repo+'/git/blobs/'+entry.sha);
  const text=new TextDecoder().decode(Uint8Array.from(atob(blob.content),c=>c.charCodeAt(0)));
  return {...JSON.parse(text),id:entry.id,sha:entry.sha};
}
export async function submit(post,remove){
  if(!key||!/^[-a-zA-Z0-9_]+$/.test(post.id)||remove&&!post.sha)throw Error('请重新连接并选择文章');
  const {id,title,section,html,sha}=post;
  const date=new Date().toISOString();
  const payload={message:(remove?'Unpublish ':'Publish ')+title,branch:'main',sha:sha||undefined};
  if(!remove)payload.content=encode({id,title,section,html,date});
  const result=await call(folder+'/'+id+'.json',remove?'DELETE':'PUT',payload);
  return remove?{}:{id,title,section,date,sha:result.content.sha};
}
