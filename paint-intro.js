const vertexSource=`
attribute vec2 a_position;
varying vec2 v_uv;
void main(){
  gl_Position=vec4(a_position,0.0,1.0);
  v_uv=vec2((a_position.x+1.0)*0.5,(1.0-a_position.y)*0.5);
}`;

const fragmentSource=`
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_paint;
uniform sampler2D u_height;
uniform vec2 u_image;
uniform vec2 u_heightSize;
uniform vec2 u_viewport;
uniform vec2 u_baseSize;
uniform float u_progress;

float heightAt(vec2 uv){return dot(texture2D(u_height,clamp(uv,0.0,1.0)).rgb,vec3(0.2126,0.7152,0.0722));}

void main(){
  float p=clamp(u_progress,0.0,1.0);
  vec2 pixel=v_uv*u_viewport;
  float cover=max(u_viewport.x/u_image.x,u_viewport.y/u_image.y);
  vec2 paintedSize=u_image*cover;
  vec2 uv=(pixel+(paintedSize-u_viewport)*0.5)/paintedSize;
  float zoom=mix(1.045,1.0,smoothstep(0.0,0.9,p));
  uv=(uv-0.5)/zoom+0.5;
  vec3 pigment=texture2D(u_paint,uv).rgb;

  // The existing impasto image also supplies a relief field. Raking light
  // catches its brush ridges rather than placing a glow over a flat image.
  vec2 texel=1.1/u_heightSize;
  float left=heightAt(uv-vec2(texel.x,0.0));
  float right=heightAt(uv+vec2(texel.x,0.0));
  float up=heightAt(uv-vec2(0.0,texel.y));
  float down=heightAt(uv+vec2(0.0,texel.y));
  vec3 normal=normalize(vec3((left-right)*3.2,(up-down)*3.2,1.0));
  vec3 light=normalize(vec3(-0.82,-0.42,mix(0.24,1.05,smoothstep(0.1,0.85,p))));
  float diffuse=max(dot(normal,light),0.0);
  vec3 halfVector=normalize(light+vec3(0.0,0.0,1.0));
  float specular=pow(max(dot(normal,halfVector),0.0),24.0);

  vec2 center=vec2(0.5,0.48);
  float distance=length((v_uv-center)*vec2(u_viewport.x/u_viewport.y,1.0));
  float radius=0.025+1.35*pow(p,1.45);
  float pool=1.0-smoothstep(radius*0.4,radius,distance);
  float fill=smoothstep(0.28,0.9,p);
  vec3 warmth=mix(vec3(1.0,0.89,0.73),vec3(1.0),smoothstep(0.28,0.8,p));
  vec3 relief=pigment*warmth*(0.55+diffuse*0.5)+vec3(specular*0.025);
  float illumination=clamp(0.035+pool*0.62+fill*0.58,0.0,1.0);
  vec3 color=mix(vec3(25.0,21.0,31.0)/255.0,relief,illumination);

  // Match the homepage's fixed paint background at the end of the shot.
  vec2 basePoint=v_uv*u_baseSize;
  float t=clamp(dot(basePoint,u_baseSize)/dot(u_baseSize,u_baseSize),0.0,1.0);
  vec3 a=vec3(185.0,165.0,207.0)/255.0;
  vec3 b=vec3(170.0,145.0,193.0)/255.0;
  vec3 c=vec3(181.0,160.0,205.0)/255.0;
  vec3 base=t<0.5?mix(a,b,t*2.0):mix(b,c,(t-0.5)*2.0);
  float r=length((v_uv-vec2(0.5,0.48))/vec2(0.65,0.54));
  float mask=r<0.5?mix(0.2,0.4,r*2.0):mix(0.4,1.0,clamp((r-0.5)*2.0,0.0,1.0));
  vec3 home=mix(base,pigment,mask*0.4);
  color=mix(color,home,smoothstep(0.55,0.99,p));

  gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
}`;

export function createPaintIntro(element,{duration=3000,onComplete,stillAt}={}){
  const canvas=document.createElement('canvas');canvas.className='intro-canvas';
  canvas.setAttribute('aria-hidden','true');canvas.style.visibility='hidden';element.append(canvas);
  element.dataset.introRenderer='css';element.dataset.introStage='loading';
  const started=performance.now();
  let frame=0,timer=0,disposed=false,held=stillAt,ready=false,renderedFrames=0;
  let render=()=>{},release=()=>{};
  function show(progress){
    const p=Math.min(1,Math.max(0,progress));render(p);
    const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
    element.style.setProperty('--intro-mark-opacity',(smooth(0.06,0.2,p)*(1-smooth(0.45,0.76,p))).toFixed(4));
    const stage=p<0.18?'ember':p<0.62?'relief':p<0.94?'pigment':'ready';
    if(element.dataset.introStage!==stage)element.dataset.introStage=stage;
  }
  function complete(){clearTimeout(timer);cancelAnimationFrame(frame);frame=0;held=1;show(1);element.dataset.introFrames=String(renderedFrames);}
  function tick(now){
    frame=0;if(disposed||!ready)return;
    renderedFrames++;
    const progress=held??Math.min(1,(now-started)/duration);show(progress);
    if(held===undefined&&progress<1)frame=requestAnimationFrame(tick);
  }
  function redraw(){if(ready&&!disposed)show(held??Math.min(1,(performance.now()-started)/duration));}
  const observer=new ResizeObserver(redraw);observer.observe(element);
  addEventListener('resize',redraw,{passive:true});
  const controls={complete,destroy(){
    if(disposed)return;disposed=true;clearTimeout(timer);cancelAnimationFrame(frame);
    observer.disconnect();removeEventListener('resize',redraw);release();canvas.remove();
  }};
  if(stillAt===undefined)timer=setTimeout(()=>{complete();onComplete?.();},duration);

  let gl;
  try{gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false});}
  catch{return controls;}
  if(!gl)return controls;
  let program,vertex,fragment;
  try{
    const compile=(type,source)=>{
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    vertex=compile(gl.VERTEX_SHADER,vertexSource);fragment=compile(gl.FRAGMENT_SHADER,fragmentSource);
    program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  }catch(error){element.dataset.introError=error.message;return controls;}
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'a_position');
  gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const uniform=Object.fromEntries(['paint','height','image','heightSize','viewport','baseSize','progress'].map(name=>[name,gl.getUniformLocation(program,'u_'+name)]));
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.uniform1i(uniform.paint,0);
  const heightTexture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,heightTexture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.uniform1i(uniform.height,1);
  const image=new Image();
  render=progress=>{
    if(!ready||disposed)return;
    const bounds=element.getBoundingClientRect();if(bounds.width<1||bounds.height<1)return;
    const ratio=Math.min(devicePixelRatio||1,1.35,Math.sqrt(2000000/(bounds.width*bounds.height)));
    const width=Math.round(bounds.width*ratio),height=Math.round(bounds.height*ratio);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    gl.viewport(0,0,width,height);
    gl.uniform2f(uniform.image,image.naturalWidth,image.naturalHeight);
    gl.uniform2f(uniform.viewport,bounds.width,bounds.height);
    gl.uniform2f(uniform.baseSize,innerWidth,innerHeight);gl.uniform1f(uniform.progress,progress);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);canvas.style.visibility='visible';element.dataset.introRenderer='webgl';
  };
  release=()=>{
    gl.deleteTexture(texture);gl.deleteTexture(heightTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);
    gl.deleteShader(vertex);gl.deleteShader(fragment);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  image.onload=()=>{
    if(disposed)return;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    const relief=document.createElement('canvas');relief.width=512;relief.height=Math.round(512*image.naturalHeight/image.naturalWidth);
    const ctx=relief.getContext('2d');if(!ctx){element.dataset.introError='Relief map unavailable';return;}
    ctx.imageSmoothingQuality='high';ctx.filter='blur(1px)';
    ctx.drawImage(image,0,0,relief.width,relief.height);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,heightTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,relief);
    gl.uniform2f(uniform.heightSize,relief.width,relief.height);
    ready=true;frame=requestAnimationFrame(tick);
  };
  image.onerror=()=>{element.dataset.introError='Paint texture unavailable';};
  image.src='./assets/cream-paint-background.webp';
  canvas.addEventListener('webglcontextlost',event=>{
    if(disposed)return;
    event.preventDefault();ready=false;cancelAnimationFrame(frame);frame=0;
    element.dataset.introRenderer='css';canvas.style.display='none';
  });
  return controls;
}
