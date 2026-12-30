// Decorative optics only. The biography remains ordinary, selectable HTML.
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
uniform vec2 u_image;
uniform vec2 u_viewport;
uniform vec2 u_baseSize;
uniform vec4 u_rect;
uniform float u_radius;
uniform vec2 u_light;

// Reconstruct the authored fixed background at a viewport coordinate. The
// texture crop, pigment opacity and elliptical mask match style.css.
vec3 scene(vec2 screen){
  vec2 viewport=max(u_viewport,vec2(1.0));
  vec2 basePoint=screen/viewport*u_baseSize;
  float t=clamp(dot(basePoint,u_baseSize)/dot(u_baseSize,u_baseSize),0.0,1.0);
  vec3 a=vec3(185.0,165.0,207.0)/255.0;
  vec3 b=vec3(170.0,145.0,193.0)/255.0;
  vec3 c=vec3(181.0,160.0,205.0)/255.0;
  vec3 base=t<0.5?mix(a,b,t*2.0):mix(b,c,(t-0.5)*2.0);
  float cover=max(viewport.x/u_image.x,viewport.y/u_image.y);
  vec2 size=u_image*cover;
  vec2 uv=(screen+(size-viewport)*0.5)/size;
  vec3 pigment=texture2D(u_paint,clamp(uv,0.0,1.0)).rgb;
  vec2 ellipse=(screen/viewport-vec2(0.5,0.48))/vec2(0.65,0.54);
  float r=length(ellipse);
  float mask=r<0.5?mix(0.2,0.4,r*2.0):mix(0.4,1.0,clamp((r-0.5)*2.0,0.0,1.0));
  return mix(base,pigment,mask*0.4);
}

vec3 transmitted(vec2 screen,float blur){
  vec3 color=scene(screen)*0.4;
  color+=scene(screen+vec2(blur,0.0))*0.15;
  color+=scene(screen-vec2(blur,0.0))*0.15;
  color+=scene(screen+vec2(0.0,blur))*0.15;
  color+=scene(screen-vec2(0.0,blur))*0.15;
  return color;
}

void main(){
  vec2 size=u_rect.zw;
  vec2 p=v_uv*size;
  vec2 centered=p-size*0.5;
  vec2 q=abs(centered)-(size*0.5-u_radius);
  vec2 corner=max(q,0.0);
  float sd=length(corner)+min(max(q.x,q.y),0.0)-u_radius;
  float coverage=1.0-smoothstep(-0.65,0.65,sd);
  if(coverage<=0.0){gl_FragColor=vec4(0.0);return;}
  float depth=max(-sd,0.0);
  vec2 outward;
  if(q.x>0.0&&q.y>0.0)outward=normalize(corner)*sign(centered);
  else outward=q.x>q.y?vec2(sign(centered.x),0.0):vec2(0.0,sign(centered.y));

  // A rounded lens cross-section. Snell refraction displaces the sampled
  // pigment at the perimeter; the reading area stays flat and undistorted.
  float rim=20.0;
  float edge=1.0-clamp(depth/rim,0.0,1.0);
  float slope=1.35*edge/sqrt(max(0.025,1.0-edge*edge));
  vec3 normal=normalize(vec3(outward*slope,1.0));
  vec3 ray=refract(vec3(0.0,0.0,-1.0),normal,1.0/1.46);
  vec2 displacement=ray.xy*(24.0/max(0.25,-ray.z));
  vec2 screen=u_rect.xy+p+displacement;
  float blur=mix(0.8,4.0,smoothstep(3.0,28.0,depth));
  vec3 color=transmitted(screen,blur);
  color=mix(color,vec3(0.99,0.98,1.0),0.055);

  // Directional reflection, a narrow Fresnel rim and a restrained caustic.
  vec3 light=normalize(vec3((u_light-p)/max(size.y,160.0),1.6));
  vec3 halfVector=normalize(light+vec3(0.0,0.0,1.0));
  float fresnel=0.035+0.965*pow(1.0-normal.z,5.0);
  float specular=pow(max(dot(normal,halfVector),0.0),15.0)*edge;
  float facing=dot(outward,normalize(vec2(-0.65,-0.8)))*0.5+0.5;
  color=mix(color,vec3(1.0),fresnel*(0.18+0.45*facing));
  color+=vec3(1.0,0.99,0.96)*specular*0.15;
  float hairline=exp(-pow((depth-0.8)/0.65,2.0));
  color+=hairline*(0.055+0.15*facing);
  float innerShade=exp(-pow((depth-4.0)/2.0,2.0));
  color*=1.0-innerShade*(1.0-facing)*0.055;
  gl_FragColor=vec4(clamp(color,0.0,1.0)*coverage,coverage);
}`;

export function createLiquidGlass(element,{reducedMotion=false}={}){
  const canvas=document.createElement('canvas');
  canvas.className='glass-optics';canvas.setAttribute('aria-hidden','true');
  element.prepend(canvas);element.dataset.glass='css';
  let gl;
  try{gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true});}
  catch{return;}
  if(!gl)return;
  let program;
  try{
    const compile=(type,source)=>{
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,vertexSource));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragmentSource));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  }catch(error){element.dataset.glassError=error.message;return;}
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'a_position');
  gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const uniform=Object.fromEntries(['paint','image','viewport','baseSize','rect','radius','light'].map(name=>[name,gl.getUniformLocation(program,'u_'+name)]));
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  for(const parameter of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,parameter,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.uniform1i(uniform.paint,0);
  let ready=false,available=true,frame=0,pointer=null;
  const image=new Image();
  function draw(){
    frame=0;if(!ready||!available||document.hidden)return;
    const bounds=element.getBoundingClientRect();
    if(bounds.width<1||bounds.height<1||bounds.bottom<0||bounds.top>innerHeight)return;
    const ratio=Math.min(devicePixelRatio||1,1.5);
    const width=Math.round(bounds.width*ratio),height=Math.round(bounds.height*ratio);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    gl.viewport(0,0,width,height);
    gl.uniform2f(uniform.image,image.naturalWidth,image.naturalHeight);
    const backdrop=document.querySelector('.paint-backdrop').getBoundingClientRect();
    gl.uniform2f(uniform.viewport,backdrop.width,backdrop.height);
    gl.uniform2f(uniform.baseSize,innerWidth,innerHeight);
    gl.uniform4f(uniform.rect,bounds.left,bounds.top,bounds.width,bounds.height);
    gl.uniform1f(uniform.radius,Math.min(parseFloat(getComputedStyle(element).borderRadius),bounds.height/2,bounds.width/2));
    gl.uniform2f(uniform.light,pointer?pointer.x-bounds.left:bounds.width*.15,pointer?pointer.y-bounds.top:-bounds.height*.35);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    element.dataset.glass='liquid';
  }
  function schedule(){if(!frame&&available)frame=requestAnimationFrame(draw);}
  image.onload=()=>{
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    ready=true;schedule();
  };
  image.onerror=()=>{element.dataset.glassError='Paint texture unavailable';};
  image.src='./assets/cream-paint-background.webp';
  // ResizeObserver runs before paint: render here so the optical backdrop and
  // the new CSS crop stay aligned on the very first resized frame.
  function redraw(){cancelAnimationFrame(frame);frame=0;draw();}
  new ResizeObserver(redraw).observe(element);
  addEventListener('resize',redraw,{passive:true});
  addEventListener('scroll',schedule,{passive:true});
  document.addEventListener('visibilitychange',schedule);
  element.closest('.site-shell')?.addEventListener('transitionend',schedule);
  if(!reducedMotion&&matchMedia('(hover:hover) and (pointer:fine)').matches){
    element.addEventListener('pointermove',event=>{pointer={x:event.clientX,y:event.clientY};schedule();});
    element.addEventListener('pointerleave',()=>{pointer=null;schedule();});
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();available=false;cancelAnimationFrame(frame);frame=0;
    canvas.style.display='none';element.dataset.glass='css';
  });
}
