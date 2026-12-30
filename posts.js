export function article(post){
  const box=document.createElement('article');
  box.className='story';
  const title=document.createElement('h2'), body=document.createElement('div');
  title.textContent=post.title;
  body.innerHTML=DOMPurify.sanitize(post.html,{
    ALLOWED_TAGS:'p h1 h2 h3 h4 h5 h6 hr table thead tbody tfoot tr th td del figure figcaption mark strong em u s a blockquote ol ul li code pre br img sub sup'.split(' '),
    ALLOWED_ATTR:['href','src','alt','start','colspan','rowspan'],ALLOW_DATA_ATTR:false
  });
  body.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'});
  box.append(title,body);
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
        const link=document.createElement('a'),date=document.createElement('time');
        link.className='story-link';link.href='#'+section+'/'+post.id;
        date.textContent=post.date.slice(0,10);link.append(date,post.title);host.append(link);
      }else{
        let data=post;
        if(typeof data.html!=='string'){
          const res=await fetch('./content/'+encodeURIComponent(post.id)+'.json');
          if(!res.ok)throw Error();
          data=await res.json();
        }
        if(location.hash!==target)return;
        document.title=post.title+' · Haoyang Li';
        host.append(article(data));
      }
    }
    if(id&&!host.children.length)host.textContent='Post unavailable.';
  }catch{if(location.hash===target)host.textContent='Could not load posts. Please refresh.'}
}
