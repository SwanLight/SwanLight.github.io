import {article} from '/posts.js';
const $=id=>document.getElementById(id);
import {connect,disconnect,read,list,submit} from './github.js';
import {draftsDB} from './drafts.js';
const dialog=document.querySelector('dialog');
const status=t=>$('status').textContent=t;
if(window.top!==window.self)throw Error('请独立打开写作台');
const q=new Quill('#editor',{theme:'snow',placeholder:'开始写作，或将图片拖到这里…',
  formats:['header','bold','italic','underline','strike','list','blockquote','code-block','link','image','script'],
  modules:{toolbar:[[{header:[1,2,3,false]}],['bold','italic','underline','strike'],[{list:'ordered'},{list:'bullet'}],['blockquote','code-block'],[{script:'sub'},{script:'super'}],['link','image','clean']],
  uploader:{mimetypes:['image/png','image/jpeg','image/webp'],handler:async(range,files)=>{
    const current=id;
    try{for(const file of files){
      const bitmap=await createImageBitmap(file);
      const c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
      c.width=bitmap.width*scale;c.height=bitmap.height*scale;c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
      if(id!==current)return;
      q.insertEmbed(range.index++,'image',c.toDataURL('image/webp',.86),'user');
      q.setSelection(range.index);
    }}catch{status('图片导入失败')}
  }}}});
for(const el of document.querySelectorAll('.ql-toolbar button')){
  const label=el.getAttribute('aria-label');
  el.title=({bold:'粗体 ⌘B',italic:'斜体 ⌘I',underline:'下划线 ⌘U',strike:'删除线',blockquote:'引用','code-block':'代码块',link:'链接',image:'插入图片',clean:'清除格式','list: ordered':'编号列表','list: bullet':'项目列表','script: sub':'下标','script: super':'上标'})[label]||label;
}
let id,date,sha,drafts=[],live=[],connected=false,online=false,timer,dirty=false,chain=Promise.resolve(),version=0;
const run=fn=>async()=>{try{await fn()}catch(e){status(e.message)}};
const sectionName=v=>[...$('section').options].find(o=>o.value===v)?.textContent||v;
function snapshot(){
  return {id,date,sha,section:$('section').value,title:$('title').value,delta:q.getContents(),html:q.getSemanticHTML(),updated:Date.now()};
}
function render(){
  $('local').setAttribute('aria-pressed',!online);$('online').setAttribute('aria-pressed',online);
  $('account').textContent=connected?'SwanLight · 断开连接':'连接 GitHub';
  const rows=(online?live:drafts).filter(p=>p.title.toLowerCase().includes($('search').value.toLowerCase()));
  $('list').replaceChildren();
  if(!rows.length)$('list').textContent=$('search').value?'没有匹配的文章':online?'还没有发布文章':'写作时会自动保存到此浏览器';
  for(const p of rows){
    const b=document.createElement('button'),s=document.createElement('small');
    b.textContent=p.title||'未命名';s.textContent=(sectionName(p.section)||'文章')+' · '+new Date(p.updated||p.date).toLocaleDateString();b.append(s);
    b.setAttribute('aria-pressed',p.id===id);
    b.onclick=run(async()=>{
      await save();
      if(online&&drafts.some(d=>d.id===p.id)&&!confirm('载入线上版本？继续编辑后会覆盖同名本机草稿。'))return;
      openPost(online?await read(p):drafts.find(d=>d.id===p.id)||p);
    });
    $('list').append(b);
  }
}
function preview(on){
  $('paper').hidden=on;$('view').hidden=!on;$('preview').textContent=on?'返回编辑':'预览';
  if(on)$('view').replaceChildren(article(snapshot()));
}
function openPost(p={}){
  clearTimeout(timer);id=p.id||crypto.randomUUID();date=p.date||'';sha=p.sha||'';
  $('title').value=p.title||'';$('section').value=p.section||'journal';
  q.setContents(p.delta||q.clipboard.convert({html:DOMPurify.sanitize(p.html||'')}),'silent');
  q.history.clear();dirty=false;version++;$('remove').hidden=!date;
  $('publish').textContent=date?'更新发布':'发布';preview(false);count();render();status(date?'已有发布版本':'本机草稿');
}
function count(){$('count').textContent=q.getText().trim().length+' 字'}
function change(){
  count();dirty=true;version++;status('保存中…');clearTimeout(timer);timer=setTimeout(run(save),500);
}
function save(){
  clearTimeout(timer);
  if(!dirty)return chain;
  const p=snapshot(),v=version;
  chain=chain.catch(()=>{}).then(async()=>{
    await draftsDB('put',p);
    drafts=[p,...drafts.filter(d=>d.id!==p.id)];
    if(v===version){dirty=false;status('已保存到此浏览器')}
    render();
  });return chain;
}
q.on('text-change',change);$('title').oninput=change;$('section').onchange=change;
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}};
$('search').oninput=render;
$('new').onclick=run(async()=>{await save();online=false;openPost();$('title').focus()});
$('local').onclick=()=>{online=false;render()};
$('online').onclick=()=>{if(!connected)return dialog.showModal();online=true;render();run(async()=>{live=await list();render()})()};
$('preview').onclick=()=>preview($('view').hidden);
$('delete').onclick=run(async()=>{
  if(!confirm('删除这篇本机草稿？线上文章不受影响。'))return;
  await save();if(drafts.some(d=>d.id===id))await draftsDB('delete',id);
  drafts=drafts.filter(d=>d.id!==id);openPost();
});
$('account').onclick=run(async()=>{
  if(!connected)return dialog.showModal();
  disconnect();connected=online=false;live=[];render();
});
$('cancel').onclick=()=>dialog.close();
dialog.onclose=()=>{$('key').value=''};
$('login').onsubmit=async e=>{
  e.preventDefault();$('connect').disabled=true;$('error').textContent='正在验证…';
  try{
    live=await connect($('key').value.trim());
    connected=true;dialog.close();$('error').textContent='';status('已连接，可选择发布或已发布文章');render();
  }catch(err){$('error').textContent=err.message}finally{$('connect').disabled=false}
};
for(const action of ['publish','remove'])$(action).onclick=run(async()=>{
  await save();
  if(!connected)return dialog.showModal();
  const p=snapshot();
  if(action==='publish'&&new Blob([p.html]).size>5000000)return status('单篇请控制在 5 MB 内，可减少图片后再发布');
  if(action==='publish'&&(!p.title.trim()||(!q.getText().trim()&&!p.html.includes('<img'))))return status('请填写标题和正文');
  if(!confirm(action==='remove'?'从主页下线并保留草稿？Git 历史仍保留原文。':'公开发布到 '+sectionName(p.section)+'？文章和图片将进入公开 Git 历史。'))return;
  document.body.inert=true;status('正在提交…');
  try{
    const result=await submit(p,action==='remove');
    live=live.filter(item=>item.id!==p.id);
    if(result.sha)live.unshift(result);
    sha=result.sha||'';date=result.date||'';dirty=true;await save();
    $('remove').hidden=!date;$('publish').textContent=date?'更新发布':'发布';
    status('已提交到 GitHub，等待 Pages 更新');
  }finally{document.body.inert=false}
});
await run(async()=>{drafts=(await draftsDB('getAll')).sort((a,b)=>b.updated-a.updated);openPost(drafts[0])})();
$('export').onclick=()=>{
  const {title,section,html}=snapshot();
  const url=URL.createObjectURL(new Blob([JSON.stringify({title,section,html})],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=(title||'SWAN')+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
$('import').onclick=()=>$('file').click();
$('file').onchange=run(async()=>{
  const file=$('file').files[0];if(!file)return;
  $('file').value='';
  const {title,section,html}=JSON.parse(await file.text());
  if(typeof title!=='string'||typeof html!=='string'||![...$('section').options].some(o=>o.value===section))throw Error('请选择 SWAN 导出的草稿');
  await save();online=false;openPost({title,section,html});change();await save();
});
addEventListener('keydown',event=>{
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){
    event.preventDefault();run(save)();
  }
});
