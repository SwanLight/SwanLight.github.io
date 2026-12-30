// A shared perspective scene: real sphere geometry, paint relief, and one depth
// buffer for all planets and rings. HTML buttons remain the accessible targets.
const CAMERA=7, ORBIT_DEPTH=4.8, RADIUS=.3;
export function projectOrbit(angle,width,height,count=6){
  const diameter=width<365?230:width<650?250:width<1000?286:312;
  const frontDistance=CAMERA-ORBIT_DEPTH;
  const focal=diameter*Math.sqrt(frontDistance**2-RADIUS**2)/(2*RADIUS);
  const orbitX=width*.35*(CAMERA-ORBIT_DEPTH*.5)/(focal*Math.sin(Math.PI/3));
  const orbitY=height*.275*frontDistance/focal;
  const centerY=height*.24;
  return {width,height,focal,items:Array.from({length:count},(_,i)=>{
    const phase=i*Math.PI*2/count-angle,depth=CAMERA-ORBIT_DEPTH*Math.cos(phase);
    const x=Math.sin(phase)*orbitX,y=-Math.cos(phase)*orbitY;
    const centerScale=focal*depth/(depth**2-RADIUS**2);
    return {x,y,z:depth,screenX:width/2+centerScale*x,screenY:centerY-centerScale*y,
      hitWidth:2*focal*RADIUS*Math.sqrt(depth**2+x*x-RADIUS**2)/(depth**2-RADIUS**2),
      hitHeight:2*focal*RADIUS*Math.sqrt(depth**2+y*y-RADIUS**2)/(depth**2-RADIUS**2),
      diameter:2*focal*RADIUS/Math.sqrt(depth**2-RADIUS**2),spin:phase*.42+i*.76,index:i};
  }),centerY};
}

const vertexSource=`
attribute vec3 a_normal;
attribute vec2 a_uv;
uniform vec3 u_center;
uniform vec2 u_viewport;
uniform float u_focal;
uniform float u_centerY;
uniform float u_spin;
uniform float u_ring;
varying vec3 v_normal;
varying vec3 v_position;
varying vec3 v_local;
varying vec3 v_tangent;
varying vec3 v_bitangent;
varying vec2 v_uv;
void main(){
  float c=cos(u_spin),s=sin(u_spin);
  mat3 rotation=mat3(c,0.,-s, 0.,1.,0., s,0.,c);
  vec3 local=a_normal;
  vec3 normal=rotation*local;
  vec3 position;
  if(u_ring>.5){
    vec3 axisU=vec3(.9397,.3420,0.);
    vec3 axisV=vec3(-.1265,.3477,.9290);
    position=u_center+(axisU*local.x+axisV*local.z);
    normal=normalize(cross(axisU,axisV));
  }else{
    // A restrained irregular edge keeps the paint from looking machined.
    float edge=1.+.0035*sin(local.x*29.+local.y*17.)*sin(local.z*24.-local.y*11.);
    position=u_center+normal*.3*edge;
  }
  float phi=a_uv.x*6.2831853;
  v_tangent=rotation*vec3(-sin(phi),0.,cos(phi));
  v_bitangent=rotation*cross(local,vec3(-sin(phi),0.,cos(phi)));
  v_local=local;v_normal=normal;v_position=position;v_uv=a_uv;
  float offsetY=(.5-u_centerY/u_viewport.y)*2.;
  gl_Position=vec4(position.x*u_focal*2./u_viewport.x,
    position.y*u_focal*2./u_viewport.y+offsetY*position.z,
    1.1052632*position.z-2.1052632,position.z);
}`;
const fragmentSource=`
precision highp float;
uniform sampler2D u_paint;
uniform float u_seed;
uniform float u_ring;
uniform vec3 u_colorA;
uniform vec3 u_colorB;
uniform vec3 u_colorC;
varying vec3 v_normal;
varying vec3 v_position;
varying vec3 v_local;
varying vec3 v_tangent;
varying vec3 v_bitangent;
varying vec2 v_uv;
vec2 mirrored(vec2 p){return 1.-abs(mod(p,2.)-1.);}
float heightAt(vec2 uv){return dot(texture2D(u_paint,mirrored(uv)).rgb,vec3(.2126,.7152,.0722));}
float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main(){
  // Mirrored mapping stays continuous at the longitude seam and the poles.
  vec2 uv=v_uv*vec2(4.,2.)+vec2(u_seed*.31,u_seed*.17);
  float h=heightAt(uv);
  float dx=heightAt(uv+vec2(.002,0.))-heightAt(uv-vec2(.002,0.));
  float dy=heightAt(uv+vec2(0.,.002))-heightAt(uv-vec2(0.,.002));
  vec3 normal=normalize(v_normal-(normalize(v_tangent)*dx+normalize(v_bitangent)*dy)*3.8);
  vec3 local=normalize(v_local);
  float paint=noise(local*3.+u_seed)*.73+noise(local*6.-u_seed)*.27;
  float daub=noise(local*2.2+vec3(6.2,u_seed,1.7));
  // Each world has one pigment family; cream is a small accent, not a second
  // unrelated color that muddies the silhouette or makes every planet alike.
  vec3 color=mix(u_colorA,u_colorB,smoothstep(.32,.7,paint)*.6);
  color=mix(color,u_colorC,smoothstep(.53,.74,daub)*.38);
  color*=1.+(h-.72)*.32;
  if(u_ring>.5){
    normal=normalize(v_normal);
    if(dot(normal,-v_position)<0.)normal=-normal;
    color=mix(vec3(.96,.84,.69),vec3(.83,.69,.72),.25+.12*sin(v_uv.x*180.));
    color*=.94+h*.08;
  }
  vec3 light=normalize(vec3(-.65,.9,-1.25));
  vec3 view=normalize(-v_position),halfVector=normalize(light+view);
  float diffuse=max(dot(normal,light),0.);
  float soft=max((dot(normal,light)+.25)/1.25,0.);
  float specular=pow(max(dot(normal,halfVector),0.),25.)*.035;
  vec3 linear=pow(max(color,vec3(0.)),vec3(2.2));
  vec3 shaded=linear*(.36+.57*diffuse+.08*soft);
  shaded+=vec3(.95,.85,.71)*specular;
  // A little lavender from the surroundings fills the unlit edge.
  shaded+=vec3(.22,.15,.29)*.04*(1.-diffuse);
  vec3 outputColor=pow(max(shaded,vec3(0.)),vec3(1./2.2));
  float haze=smoothstep(3.,12.,v_position.z)*.07;
  gl_FragColor=vec4(mix(outputColor,vec3(.71,.63,.79),haze),1.);
}`;

export const planetPalettes=[
  ['#F4D18C','#E6BB70','#FFF0C9'], // butter
  ['#B2CFA0','#8FB58B','#E2EDC9'], // pistachio
  ['#F1B28E','#E49B7C','#FFE0BF'], // apricot
  ['#A3CDDF','#83B6D0','#D9EBF1'], // powder blue
  ['#BFBAE8','#A49AD4','#E6E0F8'], // lavender
  ['#EAB2C8','#D593B2','#F9D9E5']  // rose
];
const palettes=planetPalettes.map(colors=>colors.map(hex=>[1,3,5].map(p=>parseInt(hex.slice(p,p+2),16)/255)));

function geometry(ring=false){
  const vertices=[],indices=[],rows=ring?1:64,columns=96;
  for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++){
    const u=x/columns,v=y/rows,phi=u*Math.PI*2,theta=v*Math.PI;
    if(ring){const r=.395+v*.07;vertices.push(Math.cos(phi)*r,0,Math.sin(phi)*r,v,u);}
    else vertices.push(Math.sin(theta)*Math.cos(phi),Math.cos(theta),Math.sin(theta)*Math.sin(phi),u,v);
  }
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    const a=y*(columns+1)+x,b=a+columns+1;indices.push(a,b,a+1,b,b+1,a+1);
  }
  return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
}

export function createPlanetScene(container){
  const canvas=document.createElement('canvas');canvas.className='planet-canvas';canvas.setAttribute('aria-hidden','true');
  container.prepend(canvas);container.dataset.planetRenderer='css';
  let gl,ready=false,disposed=false,lastScene=null,draws=0,successor=null;
  try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,depth:true});}catch{}
  if(!gl){canvas.remove();return {render(){},destroy(){}};}
  const shaders=[],buffers=[];
  let program,texture;
  function release(){
    if(texture)gl.deleteTexture(texture);
    for(const b of buffers)gl.deleteBuffer(b);
    if(program)gl.deleteProgram(program);
    for(const s of shaders)gl.deleteShader(s);
  }
  try{
    const compile=(type,source)=>{
      const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));return shader;
    };
    program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertexSource));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragmentSource));gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  }catch(error){container.dataset.planetError=error.message;release();canvas.remove();return {render(){},destroy(){}};}
  gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
  const uniforms=Object.fromEntries(['center','viewport','focal','centerY','spin','ring','paint','seed','colorA','colorB','colorC'].map(k=>[k,gl.getUniformLocation(program,'u_'+k)]));
  const normal=gl.getAttribLocation(program,'a_normal'),uv=gl.getAttribLocation(program,'a_uv');
  function upload(data){
    const vertex=gl.createBuffer(),index=gl.createBuffer();buffers.push(vertex,index);
    gl.bindBuffer(gl.ARRAY_BUFFER,vertex);gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.indices,gl.STATIC_DRAW);
    return {vertex,index,count:data.indices.length};
  }
  const sphere=upload(geometry()),ring=upload(geometry(true));
  function bind(mesh){
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertex);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
    gl.enableVertexAttribArray(normal);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
  }
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.uniform1i(uniforms.paint,0);
  function render(scene){
    if(successor){successor.render(scene);return;}
    lastScene=scene;if(!ready||disposed||scene.width<1||scene.height<1)return;
    // Overscan keeps a ring or sphere from being cut by the canvas rectangle
    // when it crosses the stage edge on a narrow screen.
    const padding=40,renderWidth=scene.width+padding*2,renderHeight=scene.height+padding*2;
    canvas.style.left=canvas.style.top=-padding+'px';canvas.style.right=canvas.style.bottom='auto';
    canvas.style.width=renderWidth+'px';canvas.style.height=renderHeight+'px';
    const ratio=Math.min(devicePixelRatio||1,1.6,Math.sqrt(1800000/(renderWidth*renderHeight)));
    const w=Math.round(renderWidth*ratio),h=Math.round(renderHeight*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniforms.viewport,renderWidth,renderHeight);gl.uniform1f(uniforms.focal,scene.focal);gl.uniform1f(uniforms.centerY,scene.centerY+padding);
    for(const item of scene.items){
      const colors=palettes[item.index%palettes.length];
      gl.uniform3f(uniforms.center,item.x,item.y,item.z);gl.uniform1f(uniforms.spin,item.spin);gl.uniform1f(uniforms.seed,item.index*1.73+1.2);
      for(let i=0;i<3;i++)gl.uniform3fv(uniforms['color'+['A','B','C'][i]],colors[i]);
      gl.uniform1f(uniforms.ring,0);bind(sphere);gl.drawElements(gl.TRIANGLES,sphere.count,gl.UNSIGNED_SHORT,0);
      if(item.index===1){gl.uniform1f(uniforms.ring,1);bind(ring);gl.drawElements(gl.TRIANGLES,ring.count,gl.UNSIGNED_SHORT,0);}
    }
    container.dataset.planetRenderer='webgl';container.dataset.planetFrames=String(++draws);
  }
  const paint=new Image();paint.onload=()=>{
    if(disposed)return;
    // Power-of-two texture enables mipmaps, keeping distant brushwork stable.
    const material=document.createElement('canvas');material.width=1024;material.height=1024;
    const ctx=material.getContext('2d');if(!ctx)return;ctx.drawImage(paint,0,0,1024,1024);
    gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,material);gl.generateMipmap(gl.TEXTURE_2D);
    ready=true;if(lastScene)render(lastScene);
  };paint.onerror=()=>{container.dataset.planetError='Paint material unavailable';};paint.src='./assets/cream-paint-background.webp';
  canvas.addEventListener('webglcontextlost',event=>{
    if(disposed)return;event.preventDefault();ready=false;container.dataset.planetRenderer='css';canvas.style.visibility='hidden';
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(disposed)return;disposed=true;release();canvas.remove();successor=createPlanetScene(container);if(lastScene)successor.render(lastScene);
  });
  const controls={render,destroy(){if(successor){successor.destroy();return;}if(disposed)return;disposed=true;paint.onload=null;paint.onerror=null;release();canvas.remove();}};
  return controls;
}

export function projectSinglePlanet(index,width,height){
  return {width,height,focal:Math.min(width,height)*4.1,centerY:height*.5,
    items:[{index,x:0,y:0,z:3.4,spin:index*.76}]};
}
