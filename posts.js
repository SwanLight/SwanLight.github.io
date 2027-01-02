const SAFE_CALLOUTS=new Set(['bulb','pin','spark','warn','lab','book','target','leaf'])
const SAFE_TONES=new Set(['violet','amber','mint','sky','rose'])
const SAFE_INKS=new Set(['violet','rose','amber','emerald','sky','coral','slate'])
const SAFE_TINTS=new Set(['violet','rose','amber','emerald','sky','lemon','mist'])
const LANG_LABELS={
  plain:'Code',python:'Python',cpp:'C / C++',javascript:'JavaScript',typescript:'TypeScript',
  bash:'Shell',rust:'Rust',json:'JSON',latex:'LaTeX',html:'HTML',css:'CSS'
}
const AUTHOR_TONES=['#7d5ba6','#5d8cc7','#b76b83','#5b9b87','#b5814b','#7b729c']
function safeHttps(value){
  if(typeof value!=='string'||!value.trim())return ''
  try{const u=new URL(value.trim());return u.protocol==='https:'&&!u.username&&!u.password?u.toString().slice(0,300):''}catch{return ''}
}
function cleanAuthors(list){
  if(!Array.isArray(list))return []
  const out=[],seen=new Set()
  for(const item of list){
    if(!item||typeof item!=='object')continue
    const name=String(item.name||item.login||'').replace(/\s+/g,' ').trim().slice(0,60)
    if(!name)continue
    const login=typeof item.login==='string'&&/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(item.login.trim())?item.login.trim():''
    const id=String(item.id||(login?'gh:'+login.toLowerCase():name.toLowerCase())).slice(0,80)
    if(seen.has(id))continue
    seen.add(id)
    out.push({id,name,login,avatar:safeHttps(item.avatar),url:safeHttps(item.url)||(login?'https://github.com/'+login:'')})
    if(out.length>=12)break
  }
  return out
}
function authorTone(seed=''){
  let h=0;for(let i=0;i<seed.length;i++)h=(h*31+seed.charCodeAt(i))>>>0
  return AUTHOR_TONES[h%AUTHOR_TONES.length]
}
function authorMono(name=''){
  const s=String(name).trim()
  if(!s)return '?'
  if(/^[\u4e00-\u9fff]/.test(s))return s.slice(0,1)
  const parts=s.split(/\s+/).filter(Boolean)
  return parts.length>=2?(parts[0][0]+parts[parts.length-1][0]).toUpperCase():s.slice(0,2).toUpperCase()
}
function renderAuthorsRow(authors){
  const wrap=document.createElement('div')
  wrap.className='storyAuthors'
  wrap.setAttribute('aria-label','作者')
  for(const a of authors){
    const item=a.url?document.createElement('a'):document.createElement('span')
    item.className='storyAuthor'
    if(a.url){item.href=a.url;item.target='_blank';item.rel='noopener noreferrer'}
    const av=document.createElement('span')
    av.className='storyAv'
    av.style.setProperty('--av-bg',authorTone(a.id||a.name))
    const mono=document.createElement('span')
    mono.className='storyAvMono';mono.setAttribute('aria-hidden','true');mono.textContent=authorMono(a.name)
    av.append(mono)
    if(a.avatar){
      const img=document.createElement('img')
      img.src=a.avatar;img.alt='';img.width=22;img.height=22;img.loading='lazy';img.referrerPolicy='no-referrer'
      img.onerror=()=>img.remove()
      av.append(img)
    }
    const label=document.createElement('span')
    label.className='storyAuthorName';label.textContent=a.name
    item.append(av,label)
    wrap.append(item)
  }
  return wrap
}

export function releaseRef(url){
  return typeof url==='string'&&/^https:\/\/github\.com\/SwanLight\/SwanLight\.github\.io\/releases\/download\/swan-([a-f0-9-]{36})\/\1\.[a-z0-9]+$/.test(url)
}
export function playerURL(input){
  try{
    const url=new URL(input)
    if(url.protocol!=='https:')return ''
    const host=url.hostname.replace(/^(www\.|m\.)/,'')
    if(host==='bilibili.com'){
      const id=url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10})(?:\/|$)/)?.[1]
      const part=Number(url.searchParams.get('p'))||1
      if(id&&Number.isSafeInteger(part)&&part>0)return 'https://player.bilibili.com/player.html?bvid='+id+'&p='+part+'&autoplay=0&danmaku=0'
    }
    const id=host==='youtu.be'?url.pathname.slice(1):host==='youtube.com'?(url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)$/)?.[1]):''
    if(/^[a-zA-Z0-9_-]{11}$/.test(id||''))return 'https://www.youtube-nocookie.com/embed/'+id
  }catch{}
  return ''
}
export function playerCard(url){
  const el=document.createElement('span')
  el.className='playerCard'
  const frame=playerURL(url)
  if(!frame)return el
  const play=document.createElement('button')
  play.type='button'
  play.textContent=frame.includes('bilibili')?'▶  在此播放 B 站视频':'▶  在此播放 YouTube 视频'
  play.onclick=()=>{
    const iframe=document.createElement('iframe')
    iframe.src=frame
    iframe.allowFullscreen=true
    iframe.referrerPolicy='strict-origin-when-cross-origin'
    iframe.title='实验视频'
    el.replaceChildren(iframe)
  }
  const link=document.createElement('a')
  link.href=url;link.textContent='在原站打开 ↗';link.target='_blank';link.rel='noopener noreferrer'
  el.append(play,link)
  return el
}
export function mediaRef(url){
  return releaseRef(url)||typeof url==='string'&&/^\/media\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(url)
}

function openStoryLightbox(src,alt=''){
  if(document.getElementById('lightbox'))return // Editor handles its own #lightbox
  let overlay=document.querySelector('.swanLightbox')
  if(!overlay){
    overlay=document.createElement('div')
    overlay.className='swanLightbox'
    overlay.setAttribute('role','dialog')
    overlay.setAttribute('aria-label','图片放大预览')
    const img=document.createElement('img')
    const close=document.createElement('button')
    close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭预览')
    const hide=()=>{overlay.hidden=true;img.removeAttribute('src')}
    overlay.onclick=e=>{if(e.target!==img)hide()}
    close.onclick=hide
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!overlay.hidden)hide()})
    overlay.append(img,close)
    document.body.append(overlay)
  }
  const img=overlay.querySelector('img')
  img.src=src;img.alt=alt
  overlay.hidden=false
}

export function article(post){
  const box=document.createElement('article');
  box.className='story';
  const title=document.createElement('h2'), body=document.createElement('div');
  title.textContent=post.title;
  const posters=[]
  body.innerHTML=DOMPurify.sanitize(post.html.replace(/ poster="(data:image\/(?:jpeg|webp);base64,[a-zA-Z0-9+/=]+)"/g,(_,value)=>' data-cover="'+posters.push(value)+'"'),{
    ALLOWED_TAGS:'p h1 h2 h3 h4 h5 h6 hr table thead tbody tfoot tr th td del figure figcaption mark strong em u s a blockquote ol ul li code pre br img video audio span sub sup math semantics mi mn mrow mo mtext mfrac mroot msqrt msup msub msubsup mtable mtr mtd mspace mover munder munderover mstyle mpadded mphantom menclose mmultiscripts mprescripts none'.split(' '),
    ALLOWED_ATTR:['href','data-cover','src','alt','width','height','controls','playsinline','preload','data-player','data-name','data-file','data-place','data-boxw','data-boxh','data-tblalign','data-cellbg','data-list','data-callout','data-tone','data-lang','data-ink','data-tint','start','colspan','rowspan','display','mathvariant','stretchy','fence','linethickness','columnalign','rowalign','displaystyle','scriptlevel','accent','accentunder'],ALLOW_DATA_ATTR:false
  });
  // Strict whitelist enforcement on presentation data-* attributes
  for(const el of body.querySelectorAll('[data-callout]'))if(!SAFE_CALLOUTS.has(el.dataset.callout))el.removeAttribute('data-callout')
  for(const el of body.querySelectorAll('[data-tone]'))if(!SAFE_TONES.has(el.dataset.tone))el.removeAttribute('data-tone')
  for(const el of body.querySelectorAll('[data-ink]'))if(!SAFE_INKS.has(el.dataset.ink))el.removeAttribute('data-ink')
  for(const el of body.querySelectorAll('[data-tint]'))if(!SAFE_TINTS.has(el.dataset.tint))el.removeAttribute('data-tint')
  for(const el of body.querySelectorAll('td[data-cellbg]'))if(!SAFE_TINTS.has(el.dataset.cellbg))el.removeAttribute('data-cellbg')
  for(const el of body.querySelectorAll('td[data-tblalign]'))if(!['left','center','right'].includes(el.dataset.tblalign))el.removeAttribute('data-tblalign')
  for(const el of body.querySelectorAll('li[data-list]'))if(!['checked','unchecked'].includes(el.dataset.list))el.removeAttribute('data-list')

  const walk=document.createTreeWalker(body,NodeFilter.SHOW_TEXT)
  while(walk.nextNode()){
    const t=walk.currentNode
    if(!t.parentElement.closest('pre,code,math'))t.data=t.data.replace(/\u00a0/g,' ')
  }
  body.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'});
  for(const pre of body.querySelectorAll('pre')){
    const lang=pre.dataset.lang
    const wrap=document.createElement('div')
    wrap.className='codeFrame'
    const head=document.createElement('div')
    head.className='codeFrameBar'
    const tag=document.createElement('span')
    tag.textContent=LANG_LABELS[lang]||'Code'
    const copy=document.createElement('button')
    copy.type='button';copy.textContent='复制'
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(pre.textContent.replace(/^\n|\n$/g,''))
        copy.textContent='已复制 ✓'
        setTimeout(()=>{copy.textContent='复制'},1400)
      }catch{}
    }
    head.append(tag,copy)
    pre.replaceWith(wrap)
    wrap.append(head,pre)
  }
  for(const node of body.querySelectorAll('span[data-file]')){
    node.replaceChildren(attachmentCard(node))
  }
  for(const node of body.querySelectorAll('span[data-player]')){
    node.replaceChildren(playerCard(node.dataset.player))
  }
  for(const el of body.querySelectorAll('img,video,audio')){
    if(el.tagName==='IMG'){
      el.addEventListener('click',()=>openStoryLightbox(el.src,el.alt))
    }
    if(!releaseRef(el.getAttribute('src')))continue
    const a=document.createElement('a')
    a.className='releaseDownload'
    a.href=el.src;a.target='_blank';a.rel='noopener noreferrer'
    a.textContent='在 GitHub 下载原文件 ↗'
    el.addEventListener('error',()=>{el.hidden=true})
    el.parentElement.after(a)
  }
  for(const audio of body.querySelectorAll('audio')){
    if(!mediaRef(audio.getAttribute('src'))&&!/^data:audio\/(mpeg|mp3|m4a|mp4|aac|webm|ogg|wav|x-wav|x-m4a|flac|x-flac|opus|aiff|x-aiff);base64,/i.test(audio.getAttribute('src')||''))audio.remove()
    else {audio.controls=true;audio.preload='metadata'}
  }
  for(const clip of body.querySelectorAll('video')){
    const cover=posters[Number(clip.dataset.cover)-1]||''
    if(/^data:image\/(jpeg|webp);base64,[\w+/=]+$/.test(cover))clip.poster=cover
    clip.removeAttribute('data-cover')
    if(!mediaRef(clip.getAttribute('src'))&&!/^data:video\/(mp4|webm|ogg|quicktime|x-m4v|x-matroska|matroska);base64,/i.test(clip.getAttribute('src')||''))clip.remove()
    else {clip.controls=true;clip.playsInline=true;clip.preload='metadata'}
  }
  styleMedia(body)
  box.append(title)
  const authors=cleanAuthors(post.authors)
  if(post.date||authors.length){
    const metaBar=document.createElement('div')
    metaBar.className='storyMeta'
    if(authors.length)metaBar.append(renderAuthorsRow(authors))
    if(post.date){
      const time=document.createElement('time')
      time.className='publishedOn';time.dateTime=time.textContent=post.date.slice(0,10)
      metaBar.append(time)
    }
    box.append(metaBar)
  }
  box.append(body)
  return box;
}
export async function showPosts(section){
  const host=document.querySelector('#stories');
  const target=location.hash;
  host.replaceChildren();
  try{
    const response=await fetch('./content/posts.json',{cache:'no-cache'});
    if(!response.ok)throw Error();
    const local=await response.json();
    const web=await fetch('./content/stories.json',{cache:'no-cache'})
      .then(r=>r.ok?r.json():[]).catch(()=>[]);
    const list=[...web,...local].filter(p=>p.section===section)
      .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    if(location.hash!==target)return;
    document.querySelector('.empty-note').hidden=list.length>0||section==='about';
    const id=target.split('/')[1];
    for(const post of list){
      if(id&&post.id!==id)continue;
      if(!id){
        const link=document.createElement('a'),date=document.createElement('time'),titleEl=document.createElement('span');
        link.className='story-link';link.href='#'+section+'/'+post.id;
        date.textContent=post.date.slice(0,10);titleEl.className='story-link-title';titleEl.textContent=post.title;
        link.append(date,titleEl);
        const listAuthors=cleanAuthors(post.authors);
        if(listAuthors.length){
          const by=document.createElement('span');
          by.className='story-link-authors';
          by.textContent=listAuthors.map(a=>a.name).join(' · ');
          link.append(by);
        }
        host.append(link);
      }else{
        let data=post;
        if(typeof data.html!=='string'){
          const res=await fetch('./content/'+encodeURIComponent(post.id)+'.json');
          if(!res.ok)throw Error();
          data=await res.json();
        }
        if(location.hash!==target)return;
        document.title=post.title+' · Haoyang Li';
        const view=article(data);
        host.append(view);
        if(typeof window!=='undefined'&&typeof CustomEvent==='function'){
          window.dispatchEvent(new CustomEvent('swan:article',{detail:{id:post.id,title:post.title,section,element:view}}));
        }
      }
    }
    if(id&&!host.children.length)host.textContent='Post unavailable.';
  }catch{if(location.hash===target)host.textContent='Could not load posts. Please refresh.'}
}

export function styleMedia(root){
  for(const el of root.querySelectorAll("img[width][height],video[width][height]")){const ratio=Number(el.getAttribute("width"))+"/"+Number(el.getAttribute("height"));if(el.style.getPropertyValue("--box-ratio")!==ratio)el.style.setProperty("--box-ratio",ratio)}
  const len=n=>n>0&&n<=4096?Math.round(Number(n))+'px':''
  for(const el of root.querySelectorAll('p:has(> img),p:has(> video),p[style*="--share"]')){
    const count=el.querySelectorAll(':scope > img,:scope > video').length
    const share=count>1?'calc('+(92/count)+'% - 12px)':''
    if(el.style.getPropertyValue('--share')!==share)el.style.setProperty('--share',share)
  }
  for(const table of root.querySelectorAll('table')){
    const cell=table.querySelector('td[data-tblalign],td[data-boxw]')||table.querySelector('td')
    if(!cell)continue
    const {boxw,boxh,tblalign,place}=cell.dataset
    const align=tblalign||(boxw&&place?place:'')
    const props={width:len(boxw),height:len(boxh),marginLeft:['right','center'].includes(align)?'auto':'0px',marginRight:align==='center'?'auto':'0px'}
    for(const [k,v] of Object.entries(props))if(table.style[k]!==v)table.style[k]=v
  }
}

export function attachmentCard(node){
  const name=(node.dataset.name||'附件').replace(/[\\/\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'_')
  const data=node.dataset.file||''
  const raw=/^@(\d+):(.+)$/.exec(data)
  const ref=raw&&mediaRef(raw[2])?raw:null
  const size=ref?Number(ref[1]):Math.max(0,Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0))
  const label=size<1024?size+' B':size<1048576?(size/1024).toFixed(1)+' KB':(size/1048576).toFixed(2)+' MB'
  const card=document.createElement('button')
  card.type='button'
  card.className='fileCard'
  card.setAttribute('aria-label','下载 '+name)
  card.title='下载 '+name
  card.innerHTML='<span></span><b></b><small></small><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/></svg>'
  card.firstChild.textContent=(name.match(/\.([a-z0-9]{1,6})$/i)?.[1]||'FILE').toUpperCase()
  card.querySelector('b').textContent=name
  card.querySelector('small').textContent=label
  card.onmousedown=e=>e.preventDefault()
  card.onclick=e=>{
    e.preventDefault()
    e.stopPropagation()
    try{
      if(ref){
        const a=document.createElement('a');a.href=ref[2];a.download=name;a.click();return
      }
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
      a.download=name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }catch{card.querySelector('small').textContent='文件数据损坏'}
  }
  return card
}
