import {showPosts} from './posts.js';
import {createOrbitController} from './orbit-controller.js';
import {createLiquidGlass} from './liquid-glass.js';
import {createPaintIntro} from './paint-intro.js';
import {createPlanetScene,projectOrbit,projectSinglePlanet,planetPalettes} from './planet-scene.js';
const worlds=[
  {id:'research',title:'Research',lines:['To follow knowledge like a sinking star,','Beyond the utmost bound of human thought.'],author:'Alfred, Lord Tennyson'},
  {id:'projects',title:'Projects',lines:['The Possible’s slow fuse is lit','By the Imagination.'],author:'Emily Dickinson'},
  {id:'art',title:'Art & Design',lines:['I have spread my dreams under your feet;','Tread softly because you tread on my dreams.'],author:'W. B. Yeats'},
  {id:'journal',title:'Notes',lines:['Time is but the stream I go a-fishing in.'],author:'Henry David Thoreau'},
  {id:'photography',title:'Photography',lines:['Hold Infinity in the palm of your hand','And Eternity in an hour.'],author:'William Blake'},
  {id:'about',title:'About',lines:['Missing me one place search another,','I stop somewhere waiting for you.'],author:'Walt Whitman',email:'haoyangli12138@163.com'}
];
const $=s=>document.querySelector(s);
const stage=$('.orbit-stage');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const step=Math.PI*2/worlds.length;
let angle=0,targetAngle=0,fromAngle=0,startedAt=0,raf=0,captionTimer=0;
let stageW=1000,stageH=550,route='';
let clickSuppressedUntil=0;
let duration=760;
const planetScene=createPlanetScene($('#planets'));
let pageScene=null;
const planets=worlds.map((w,i)=>{
  const button=document.createElement('button');button.type='button';button.className='planet';button.dataset.id=w.id;button.setAttribute('aria-label',w.title);
  button.style.setProperty('--planet-color',planetPalettes[i][0]);
  button.innerHTML='<span class="planet-visual"><span class="planet-surface"></span><span class="planet-ring"></span></span>';
  if(i===1)button.insertAdjacentHTML('beforeend','<span class="planet-ring-hit" aria-hidden="true"></span>');
  button.addEventListener('click',e=>{
    if(orbit.state.moving||performance.now()<clickSuppressedUntil){e.preventDefault();return;}
    if(i===orbit.state.index)location.hash=w.id;
    else orbit.select(i);
  });
  $('#planets').append(button);return button;
});
worlds.forEach((w,i)=>{const button=document.createElement('button');button.type='button';button.className='pagination-dot';button.setAttribute('aria-label','Show '+w.title);button.setAttribute('aria-pressed',String(i===0));button.addEventListener('click',()=>orbit.select(i));$('#pagination').append(button);});
const orbit=createOrbitController({count:worlds.length,onMove:({index,delta})=>{
  duration=760+Math.max(0,Math.abs(delta)-1)*140;
  fromAngle=angle;targetAngle+=delta*step;startedAt=performance.now();stage.dataset.rotationState='moving';stage.dataset.selectedWorld=worlds[index].id;
  clearTimeout(captionTimer);$('.planet-caption').classList.add('changing');captionTimer=setTimeout(updateCaption,reduced?0:200);
  if(reduced){snap();}else{raf=requestAnimationFrame(animate);}
}});
function paintFrame(){
  $('.orbit-viewport').style.width=document.documentElement.clientWidth+'px';
  $('#planets').style.width=stageW+'px';$('#planets').style.height=stageH+'px';
  const scene=projectOrbit(angle,stageW,stageH,worlds.length);
  scene.items.forEach((item,i)=>{
    const p=planets[i],front=i===orbit.state.index;
    p.style.width=item.hitWidth.toFixed(2)+'px';p.style.height=item.hitHeight.toFixed(2)+'px';
    p.style.transform=`translate3d(${item.screenX.toFixed(2)}px,${item.screenY.toFixed(2)}px,0) translate(-50%,-50%)`;
    p.style.zIndex=String(Math.round((13-item.z)*100));
    p.classList.toggle('is-front',front);p.setAttribute('aria-current',String(front));
    p.setAttribute('aria-label',(front?'Open ':'Show ')+worlds[i].title);
  });
  planetScene.render(scene);
}
function updateCaption(){const w=worlds[orbit.state.index];$('#planet-title').textContent=w.title;$('#planet-link').href='#'+w.id;$('.planet-caption').classList.remove('changing');[...$('#pagination').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===orbit.state.index)));}
function snap(){if(raf)cancelAnimationFrame(raf);raf=0;angle=targetAngle;orbit.finish();stage.dataset.rotationState='idle';paintFrame();}
function animate(now){
  const progress=Math.min(1,Math.max(0,(now-startedAt)/duration));
  angle=fromAngle+(targetAngle-fromAngle)*(.5-Math.cos(progress*Math.PI)/2);paintFrame();
  if(progress<1){raf=requestAnimationFrame(animate);}else{raf=0;angle=targetAngle;orbit.finish();stage.dataset.rotationState='idle';paintFrame();}
}
for(const [selector,direction] of [['.edge-prev',-1],['.edge-next',1]]){
  const button=$(selector);
  button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();orbit.step(direction);});
}
stage.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();if(e.repeat)return;orbit.step(e.key==='ArrowRight'?1:-1);}else if(e.key==='Enter'&&e.target===stage){e.preventDefault();if(!orbit.state.moving)location.hash=worlds[orbit.state.index].id;}});
let gesture=null;
stage.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.orbit-edge'))return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false};});
stage.addEventListener('pointermove',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(Math.abs(dx)>14&&Math.abs(dx)>Math.abs(dy)){gesture.dragging=true;if(e.cancelable)e.preventDefault();}});
stage.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(gesture.dragging&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)){clickSuppressedUntil=performance.now()+450;orbit.step(dx<0?1:-1);}gesture=null;});
stage.addEventListener('pointercancel',()=>{gesture=null;});
stage.addEventListener('pointerleave',e=>{if(gesture&&e.pointerType==='mouse')gesture=null;});
stage.addEventListener('click',e=>{if(performance.now()<clickSuppressedUntil){e.preventDefault();e.stopPropagation();}},true);
new ResizeObserver(()=>{stageW=stage.clientWidth;stageH=stage.clientHeight;paintFrame();}).observe(stage);
document.addEventListener('visibilitychange',()=>{if(document.hidden)snap();});
function showRoute(){
  const [id,postId]=location.hash.slice(1).split("/"),i=worlds.findIndex(w=>w.id===id),isPage=i!==-1;
  snap();$('#subpage').hidden=!isPage;$('.universe-section').hidden=isPage;$('.profile-strip').hidden=isPage;
  $('.nav-link.active')?.classList.remove('active');(id==='about'?$('.nav-link[href="#about"]'):$('.nav-link[href="#"]')).classList.add('active');
  $('#subpage').classList.toggle('reading',!!postId);
  $('.back-link').href=postId?'#'+id:'#';
  if(isPage)showPosts(id);
  if(isPage){
    const w=worlds[i],desc=$('#subpage-description');
    $('#subpage-title').textContent=w.title;
    const quote=document.createElement('blockquote');
    quote.className='epigraph-quote';
    w.lines.forEach((line,idx)=>{if(idx)quote.append(document.createElement('br'));quote.append(document.createTextNode(line));});
    const cite=document.createElement('cite');
    cite.className='epigraph-author';
    cite.textContent='— '+w.author;
    const nodes=[quote,cite];
    if(w.email){
      const contact=document.createElement('p');
      contact.className='subpage-contact';
      const mail=document.createElement('a');
      mail.href='mailto:'+w.email;mail.textContent=w.email;
      contact.append(mail);
      nodes.push(contact);
    }
    desc.replaceChildren(...nodes);
    $('.subpage-planet').style.setProperty('--planet-color',planetPalettes[i][0]);$('.subpage-planet').dataset.id=w.id;$('.empty-note').hidden=id==='about';const next=worlds[(i+1)%worlds.length];$('#next-world').href='#'+next.id;$('#next-world span').textContent=next.title;document.title=w.title+' · Haoyang Li';pageScene??=createPlanetScene($('.subpage-planet'));paintPagePlanet();
  }
  else{document.title='Haoyang Li · SWAN Lab';requestAnimationFrame(()=>{stageW=stage.clientWidth;stageH=stage.clientHeight;paintFrame();});}
  if(route!==location.hash&&id!=='universe'){window.scrollTo({top:0,behavior:'instant'});if(isPage){$('#subpage-title').setAttribute('tabindex','-1');$('#subpage-title').focus({preventScroll:true});}}route=location.hash;
}
function paintPagePlanet(){const element=$('.subpage-planet'),index=worlds.findIndex(w=>w.id===location.hash.slice(1).split('/')[0]);if(pageScene&&index!==-1)pageScene.render(projectSinglePlanet(index,element.clientWidth,element.clientHeight));}
new ResizeObserver(paintPagePlanet).observe($('.subpage-planet'));
addEventListener('hashchange',showRoute);stage.dataset.selectedWorld=worlds[0].id;showRoute();updateCaption();
const intro=$('#intro');
let introEffect;
function finishIntro(){
  if(intro.classList.contains('is-leaving')||intro.classList.contains('is-gone'))return;
  introEffect?.complete();intro.classList.add('is-leaving');
  document.body.classList.remove('intro-active');$('.site-shell').inert=false;
  setTimeout(()=>{intro.classList.add('is-gone');intro.setAttribute('aria-hidden','true');introEffect?.destroy();introEffect=null;},900);
}
if(reduced||location.hash.includes('/')){intro.classList.add('is-gone');intro.setAttribute('aria-hidden','true');}
else{document.body.classList.add('intro-active');$('.site-shell').inert=true;introEffect=createPaintIntro(intro,{duration:3000,onComplete:finishIntro});}
// Escape remains a keyboard escape hatch without adding controls to the artwork.
addEventListener('keydown',e=>{if(e.key==='Escape')finishIntro();});$('#year').textContent=new Date().getFullYear();
const backdrop=new Image();backdrop.onload=()=>document.body.classList.add('has-paint-background');backdrop.src='./assets/cream-paint-background.webp';
function paintBackground(){
  const canvas=$('.paint-canvas'),ctx=canvas.getContext('2d');if(!ctx)return;const ratio=Math.min(devicePixelRatio||1,1.5),w=innerWidth,h=innerHeight;canvas.width=w*ratio;canvas.height=h*ratio;ctx.scale(ratio,ratio);
  const base=ctx.createLinearGradient(0,0,w,h);base.addColorStop(0,'#B9A5CF');base.addColorStop(.5,'#AA91C1');base.addColorStop(1,'#B5A0CD');ctx.fillStyle=base;ctx.fillRect(0,0,w,h);
}
paintBackground();let resizeTimer;addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(paintBackground,160);});

createLiquidGlass($('.profile-glass'), {reducedMotion:reduced});
