(() => {
'use strict';
const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const canvas=$('scene');
let renderer;
try { renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false}); }
catch { $('error').hidden=false;$('error').textContent='当前浏览器没有可用的 WebGL 2。请试试更新后的 Chrome 或 Edge。';$('enter').disabled=true;return; }
let low=innerWidth<720, ratio=low?.9:1.15;
renderer.setPixelRatio(Math.min(devicePixelRatio||1,ratio));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.32;
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(56,1,.12,1350);
scene.fog=new THREE.FogExp2(0x739bb2,.0023);
scene.add(new THREE.HemisphereLight(0xb2dfff,0x334d51,2.05));
const moonlight=new THREE.DirectionalLight(0xcce4ff,2.35);
moonlight.position.set(144,110,-240);scene.add(moonlight);
const rim=new THREE.DirectionalLight(0x48e4df,1.08);rim.position.set(-120,35,65);scene.add(rim);
const time={value:0};
const vert=`
varying vec3 w;
void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
const noise=`
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
`;
const sky = new THREE.Mesh(new THREE.SphereGeometry(980,32,18),new THREE.ShaderMaterial({
 side:THREE.BackSide,depthWrite:false,uniforms:{t:time},vertexShader:vert,fragmentShader:`
 varying vec3 w;uniform float t;${noise}
 void main(){
 vec3 d=normalize(w-cameraPosition);
 float y=max(d.y,0.),a=atan(d.x,-d.z);
 vec3 c=mix(vec3(.255,.393,.475),vec3(.008,.020,.058),smoothstep(-.06,.49,d.y));
 c+=vec3(.07,.13,.17)*exp(-abs(d.y-.035)*14.)*(.6+.4*cos(a));
 vec2 cloud=vec2(a*6.,d.y*16.);float v=n(cloud+vec2(t*.013,0.))*.68+n(cloud*2.61)*.32;
 c+=vec3(.057,.10,.14)*smoothstep(.59,.77,v)*exp(-abs(d.y-.14)*4.);
 float stars=step(.993,h(floor(vec2(a,d.y)*500.)))*smoothstep(.12,.52,y);
 c+=stars*.47;
 for(int i=0;i<3;i++){
 float j=float(i), drift=.034*t;
 float base=.265+j*.126+.117*sin(a*2.7+j+drift)+.044*sin(a*6.0-j*1.7);
 float bit=d.y-base;
 float bottom=exp(-abs(bit)*62.);
 float curtain=exp(-max(bit,0.)*6.2)*smoothstep(-.012,.025,bit);
 float flow=a*84.+j*9.+14.*n(vec2(a*3.9+j,drift))+.21*t;
 float silk=.16+.60*pow(.5+.5*sin(flow),5.)+.24*n(vec2(a*74.,j+.1*bit));
 float veil=smoothstep(.19,.78,n(vec2(a*3.1+j*8.,j+.013*t)))*(.63+.37*exp(-abs(a)*.43));
 vec3 tint=mix(vec3(.025,.93,.78),vec3(.09,.36,.86),j*.29);
 c+=tint*(bottom*.85+curtain*1.35)*silk*veil;
 c+=vec3(.01,.18,.13)*exp(-abs(bit)*9.)*veil;
 }
 vec3 p=normalize(vec3(.56,.37,-1.));
 float dp=length(d-p);
 float col=1.-smoothstep(.266,.272,dp);
 c+=vec3(.36,.67,.81)*exp(-max(dp-.229,0.)*10.)*.29;
 vec2 m=vec2(dot(d-p,normalize(vec3(1.,0.,.56))),d.y-p.y)*9.;
 float lat=m.y+.32*m.x+.055*n(m*4.); float surface=.46+n(m*3.)*.17+n(m*10.)*.13+.085*sin(lat*18.+n(m*3.)*4.)+.033*sin(lat*48.);
 c=mix(c,mix(vec3(.08,.23,.40),vec3(.68,.86,1.),surface)*clamp(.85-m.x*.25+m.y*.16,.34,1.),col*.9);
 c+=vec3(.55,.80,1.)*exp(-abs(dp-.268)*220.)*.42;
 float ring=exp(-abs(d.y-p.y+.17*(d.x-p.x)+.01)*820.);
 c+=ring*smoothstep(.24,.37,abs(d.x-p.x))*(1.-smoothstep(.49,.57,abs(d.x-p.x)))*vec3(.23,.36,.48);
 gl_FragColor=vec4(c,1.);
 }`
}));
sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
function rng(seed){return()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(12013);
const height=(x,z)=>-.2+.27*Math.sin(x*.052)*Math.cos(z*.034)+.12*Math.sin((x+z)*.078);
const lakeGeo=new THREE.PlaneGeometry(1200,1200,84,84);
lakeGeo.rotateX(-Math.PI/2);
for(let i=0;i<lakeGeo.attributes.position.count;i++){
 const p=lakeGeo.attributes.position; p.setY(i,height(p.getX(i),p.getZ(i)));
}
lakeGeo.computeVertexNormals();
// Prebake the ice-fissure field once. No neighbor search per screen pixel.
function makeCrackMap(){
 const cells=17, size=low?256:384, pr=rng(86142);
 const nodes=new Float32Array(cells*cells*2), data=new Uint8Array(size*size);
 for(let i=0;i<nodes.length;i++) nodes[i]=.10+.80*pr();
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size*cells,v=(y+.5)/size*cells, ix=Math.floor(u),iy=Math.floor(v);
  let a=9,b=9;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   const index=(((iy+j+cells)%cells)*cells+(ix+i+cells)%cells)*2;
   const dx=ix+i+nodes[index]-u,dy=iy+j+nodes[index+1]-v,d=dx*dx+dy*dy;
   if(d<a){b=a;a=d;}else if(d<b)b=d;
  }
  data[y*size+x]=Math.round(clamp((Math.sqrt(b)-Math.sqrt(a))*1.6,0,1)*255);
 }
 const result=new THREE.DataTexture(data,size,size,THREE.RedFormat);
 result.minFilter=result.magFilter=THREE.LinearFilter;result.wrapS=result.wrapT=THREE.RepeatWrapping;result.needsUpdate=true;
 return result;
}
const ice=new THREE.Mesh(lakeGeo,new THREE.ShaderMaterial({
 uniforms:{t:time,cracks:{value:makeCrackMap()},carPos:{value:new THREE.Vector3()},heading:{value:new THREE.Vector2(0,-1)},scanCenter:{value:new THREE.Vector2()},scanTime:{value:99}},vertexShader:vert,fragmentShader:`
 varying vec3 w;uniform vec3 carPos;uniform vec2 heading,scanCenter;uniform float t,scanTime;uniform sampler2D cracks;${noise}
 void main(){
 vec2 p=w.xz;float dist=length(w-cameraPosition);
 float slow=n(p*.042),detail=n(p*.31),fine=n(p*2.);
 float frost=smoothstep(.58,.84,slow*.63+detail*.32+fine*.09);
 vec3 c=mix(vec3(.05,.14,.195),vec3(.22,.38,.47),slow*.87);
 c=mix(c,vec3(.61,.73,.78),frost*.69);
 float cr=texture2D(cracks,(p*.095+vec2(n(p*.082),n(p*.12+17.))*1.72)/17.).r;
 float fissure=1.-smoothstep(.008,.063,cr);
 c+=fissure*(.11+.12*slow)*vec3(.60,.85,1.)*(1.-smoothstep(95.,360.,dist));
 c+=vec3(.042,.145,.126)*pow(.5+.5*sin(p.x*.04+n(p*.021)*4.),4.)*smoothstep(.17,.66,slow);
 vec3 V=normalize(cameraPosition-w);float sheen=pow(1.-max(V.y,0.),4.);
 c+=vec3(.14,.21,.29)*sheen*(.41+.59*n(p*.028));
 vec3 reflected=reflect(-V,normalize(vec3((detail-.5)*.028,1.,(fine-.5)*.038)));
 float moon=pow(max(dot(reflected,normalize(vec3(.56,.37,-1.))),0.),6.);
 c+=vec3(.26,.44,.59)*moon*(.18+.82*sheen)*(1.-frost*.60);
 float ang=atan(reflected.x,-reflected.z);
 float veil=exp(-abs(reflected.y-.30-.088*sin(ang*2.7+t*.034))*11.);
 c+=vec3(.033,.26,.205)*veil*(.34+.66*detail)*sheen;
 vec2 rel=p-carPos.xz;float len=max(length(rel),.001);float beam=smoothstep(.83,.994,dot(rel/len,heading))*(1.-smoothstep(5.,41.,len));
 c+=beam*vec3(.52,.53,.41)*.46;
 float shadow=(1.-smoothstep(.5,2.65,length(rel*vec2(1.,.64))))*.67;c*=1.-shadow;
 float pulse=exp(-abs(distance(p,scanCenter)-scanTime*30.)*.65)*(1.-clamp(scanTime/1.2,0.,1.));
 c+=pulse*vec3(.11,.76,.60);
 c=mix(c,vec3(.31,.45,.55),1.-exp(-dist*.00165));
 c+=(fine-.5)*.034;
 gl_FragColor=vec4(c,1.);
 }`
}));scene.add(ice);
const peakNoise=new THREE.ImprovedNoise();
const peaked={p:[],c:[],i:[]};
function addPeak(x,z,width,depth,high,baseColor){
 const levels=low?12:17, sides=low?35:50, offset=peaked.p.length/3;
 const px=(rand()-.5)*width*.46,pz=(rand()-.5)*depth*.47;
 const rock=new THREE.Color(baseColor), blue=new THREE.Color(0x476879), snowColor=new THREE.Color(0xadc9db), color=new THREE.Color();
 const ph=rand()*7;
 for(let j=0;j<=levels;j++){
  const f=j/levels,r=Math.pow(1-f,.86);
  for(let i=0;i<sides;i++){
   const a=i/sides*Math.PI*2, ca=Math.cos(a),sa=Math.sin(a);
   const ridges=.16*Math.sin(a*5+ph)+.075*Math.sin(a*11-ph+f*3)+.045*Math.cos(a*17+f*7);
   const dx=width*ca*r*(.93+ridges)+px*f, dz=depth*sa*r*(.91+ridges)+pz*f;
   const fb=peakNoise.noise((x+dx)*.034,(z+dz)*.034,f*2);
   const fb2=peakNoise.noise((x+dx)*.089,(z+dz)*.089,f*5);
   const hh=high*(f+Math.sin(f*Math.PI)*(fb*.24+fb2*.09))-.62;
   peaked.p.push(x+dx,hh,z+dz);
   color.copy(rock).lerp(blue,clamp(.32+fb*.95,0,.70))
    .lerp(snowColor,clamp((f-.17+fb*.27)*1.02,0,.94));
   color.multiplyScalar(.75+.48*(.5+fb));
   peaked.c.push(color.r,color.g,color.b);
  }
 }
 for(let j=0;j<levels;j++)for(let i=0;i<sides;i++){
  const k=(i+1)%sides,a=offset+j*sides+i,b=offset+j*sides+k,c=a+sides,d=b+sides;
  peaked.i.push(a,c,b);if(j<levels-1)peaked.i.push(b,c,d);
 }
}
for(let i=0;i<24;i++){
 const a=(i/24)*Math.PI*2,d=410+rand()*128;
 addPeak(Math.sin(a)*d,Math.cos(a)*d,69+rand()*100,34+rand()*63,32+rand()*89,i%2?0x15374f:0x214057);
}
for(const [x,z,w,d,ht] of [[-159,-247,91,69,102],[-246,-169,86,70,83],[142,-224,68,58,83],[206,-170,105,70,99],[257,-299,116,67,124],[-97,-342,85,55,90],[75,-370,97,56,66],[-220,132,70,43,78],[159,173,70,58,60]]){
 addPeak(x,z,w,d,ht,0x102c43);
}
const peakGeo=new THREE.BufferGeometry();
peakGeo.setAttribute('position',new THREE.Float32BufferAttribute(peaked.p,3));
peakGeo.setAttribute('color',new THREE.Float32BufferAttribute(peaked.c,3));
peakGeo.setIndex(peaked.i);peakGeo.computeVertexNormals();
const peakMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93});
peakMat.onBeforeCompile=shader=>{
 shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 cliff; varying vec3 slopeN;')
 .replace('#include <begin_vertex>','#include <begin_vertex>\ncliff=position; slopeN=normal;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 cliff; varying vec3 slopeN;\n'+noise)
 .replace('#include <color_fragment>',[
 '#include <color_fragment>',
 'vec2 cc=cliff.xz*.098+vec2(cliff.y*.122,cliff.y*.079);',
 'float lo=n(cc+4.25), mi=n(cc*2.34), hi=n(cc*6.3);',
 'float ridgeFract=abs(sin(cliff.y*.69+lo*7.+cliff.x*.071-cliff.z*.028));',
 'float roughen=.67+.38*mi+.15*hi+.13*ridgeFract;',
 'float snowmask=smoothstep(.28,.75,normalize(slopeN).y*.92+lo*.32-.16)*smoothstep(5.,41.,cliff.y+12.*mi);',
 'vec3 frostRock=mix(vec3(.33,.46,.57),vec3(.71,.82,.87),.42+hi*.43);',
 'diffuseColor.rgb=mix(diffuseColor.rgb*roughen,frostRock,snowmask*.70);'
 ].join('\n'));
};
scene.add(new THREE.Mesh(peakGeo,peakMat));
const prism=[];
for(let k=0;k<6;k++){
 const a=k*Math.PI/3,b=(k+1)*Math.PI/3;
 const x=Math.cos(a),z=Math.sin(a), xx=Math.cos(b),zz=Math.sin(b);
 const top=.67+(k%3)*.075,nt=.67+((k+1)%3)*.075;
 const p=[x,0,z],q=[xx,0,zz],r=[x*.57+.16,top,z*.53-.10],t=[xx*.57+.16,nt,zz*.53-.10],v=[.29,1.08,-.12];
 prism.push(...p,...r,...q,...q,...r,...t,...r,...v,...t);
}
const shardGeo=new THREE.BufferGeometry();
shardGeo.setAttribute('position',new THREE.Float32BufferAttribute(prism,3));shardGeo.computeVertexNormals();
const shardMat=new THREE.MeshStandardMaterial({color:0xffffff,metalness:.23,roughness:.26,flatShading:true,emissive:0x1f7782,emissiveIntensity:.35});
const clusters=[[26,-48,12],[-37,-96,12],[84,-109,18],[-83,-135,15],[48,-201,12],[-25,-229,12],[116,-216,20],[-123,-212,15]];
const shards=new THREE.InstancedMesh(shardGeo,shardMat,clusters.length*15), dummy=new THREE.Object3D();
let ii=0, obstacles=[];
for(const [x,z,r] of clusters){
 obstacles.push({x,z,r:r*.58});
 for(let j=0;j<15;j++){
  const a=rand()*Math.PI*2, rr=Math.sqrt(rand())*r;
  dummy.position.set(x+Math.cos(a)*rr,-.32,z+Math.sin(a)*rr);
  dummy.rotation.set((rand()-.5)*.61,rand()*6.28,(rand()-.5)*.59);
  dummy.scale.set(.85+rand()*2.6,(1.1+rand()*rand()*8)*(j===0?2.1:1),.85+rand()*2.4);
  dummy.updateMatrix();shards.setMatrixAt(ii,dummy.matrix);shards.setColorAt(ii,new THREE.Color().setHSL(.49+rand()*.10,.4+rand()*.36,.27+rand()*.28));ii++;
 }
}
scene.add(shards);
const car=new THREE.Group();scene.add(car);
const steel=new THREE.MeshStandardMaterial({color:0xcfc5ad,roughness:.34,metalness:.45});
const dark=new THREE.MeshStandardMaterial({color:0x263841,roughness:.7});
const rubber=new THREE.MeshStandardMaterial({color:0x161f27,roughness:.98});
const glass=new THREE.MeshStandardMaterial({color:0x243c4a,roughness:.13,metalness:.6,emissive:0x19495b,emissiveIntensity:.35});
const accents=new THREE.MeshStandardMaterial({color:0xec9e4a,roughness:.48,metalness:.30});
const white=new THREE.MeshBasicMaterial({color:0xfaffd8}), red=new THREE.MeshBasicMaterial({color:0xff5948});
function box(g,m,x,y,z,sx,sy,sz){
 const bevel=(g===car&&Math.min(sx,sy,sz)>.105)?Math.min(.16,sy*.28,sz*.27,sx*.27):0;
 const geo=new THREE.BoxGeometry(sx,sy,sz,bevel?5:1,bevel?3:1,bevel?5:1);
 if(bevel){
  const p=geo.attributes.position,tmp=new THREE.Vector3();
  for(let k=0;k<p.count;k++){
   const x0=p.getX(k),y0=p.getY(k),z0=p.getZ(k);
   const bx=clamp(x0,-sx/2+bevel,sx/2-bevel),by=clamp(y0,-sy/2+bevel,sy/2-bevel),bz=clamp(z0,-sz/2+bevel,sz/2-bevel);
   tmp.set(x0-bx,y0-by,z0-bz).normalize().multiplyScalar(bevel);
   p.setXYZ(k,bx+tmp.x,by+tmp.y,bz+tmp.z);
  }
  geo.computeVertexNormals();
 }
 const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);g.add(o);return o;
}
box(car,dark,0,.83,0,2.56,.61,4.24);
box(car,steel,0,1.32,.13,2.35,.73,3.88);
box(car,steel,0,1.72,-1.19,2.30,.25,1.28);
box(car,steel,0,1.92,.27,2.04,.89,2.26);
box(car,glass,0,2.01,-.873,1.77,.55,.042);
box(car,glass,0,2.02,1.412,1.71,.55,.048);
box(car,dark,0,2.47,.26,2.09,.12,2.04);
box(car,accents,0,2.58,.48,1.64,.18,.86);
box(car,dark,0,2.65,.11,1.72,.08,.095);
box(car,dark,0,2.65,.84,1.72,.08,.095);
box(car,steel,0,1.12,2.33,.78,.13,.07);
for(let i=0;i<7;i++)box(car,steel,(i-3)*.127,1.39,-2.089,.033,.19,.056);
for(const x of [-.7,-.42,.42,.7])box(car,white,x,2.50,-.77,.16,.085,.12);
for(const x of [-1,1])box(car,dark,x*.98,2.55,.29,.08,.12,1.97);
box(car,dark,0,.97,-2.16,2.56,.24,.25);
box(car,dark,0,.97,2.18,2.56,.24,.24);
box(car,dark,0,1.41,-2.02,.91,.31,.12);
const wheels=[];
for(const sign of [-1,1]){
 box(car,glass,sign*1.035,2.02,.18,.04,.48,1.93);
 box(car,steel,sign*1.061,2.02,.27,.057,.54,.13);
 box(car,accents,sign*1.19,1.37,.337,.036,.10,2.95);
 box(car,white,sign*.83,1.45,-2.035,.46,.27,.06);
 box(car,red,sign*.92,1.46,2.097,.28,.39,.07);
 box(car,dark,sign*1.2,2.00,-.7,.33,.14,.30);
 for(const ax of [-1.34,1.34]){
  const pivot=new THREE.Group();pivot.position.set(sign*1.23,.68,ax);car.add(pivot);
  const tire=new THREE.Mesh(new THREE.CylinderGeometry(.64,.64,.44,14),rubber);tire.rotation.z=Math.PI/2;pivot.add(tire);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.30,.30,.465,10),steel);hub.rotation.z=Math.PI/2;pivot.add(hub);
  for(let z=0;z<8;z++){
   const a=z*Math.PI/4, v=box(pivot,dark,0,Math.cos(a)*.628,Math.sin(a)*.628,.46,.105,.16);v.rotation.x=a;
  } wheels.push({pivot,front:ax<0});
 }
}
const spare=new THREE.Mesh(new THREE.CylinderGeometry(.51,.51,.32,14),rubber);spare.rotation.x=Math.PI/2;spare.position.set(0,1.53,2.15);car.add(spare);
const spareHub=new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,.35,10),dark);spareHub.rotation.x=Math.PI/2;spareHub.position.copy(spare.position);car.add(spareHub);
const masts=[{id:'rift',name:'裂冰站',x:-34,z:-66},{id:'blue',name:'蓝晶站',x:64,z:-151},{id:'horizon',name:'远穹站',x:4,z:-237}];
for(const b of masts){
 const g=new THREE.Group();g.position.set(b.x,height(b.x,b.z),b.z);scene.add(g);
 box(g,dark,0,.19,0,5.4,.54,4.5);
 box(g,steel,0,1.04,0,1.62,1.3,1.62);box(g,dark,0,3.52,0,.25,4.1,.25);
 b.light=new THREE.MeshBasicMaterial({color:0x7effdb});box(g,b.light,0,5.55,0,.78,.44,.78);
 const ring=new THREE.Mesh(new THREE.TorusGeometry(3.2,.055,5,34),new THREE.MeshBasicMaterial({color:0x83f6d9,transparent:true,opacity:.72}));
 ring.rotation.x=-Math.PI/2;ring.position.y=.57;g.add(ring);
 const beam=new THREE.Mesh(new THREE.CylinderGeometry(.17,.56,22,8,1,true),new THREE.MeshBasicMaterial({color:0x40eec7,transparent:true,opacity:.15,blending:THREE.AdditiveBlending,depthWrite:false}));beam.position.y=15.2;g.add(beam);
 b.ring=ring;b.beam=beam;b.g=g;b.done=false;
}
const flakes=low?270:510,points=new Float32Array(flakes*3);
for(let i=0;i<flakes;i++){points[i*3]=(rand()-.5)*116;points[i*3+1]=rand()*43;points[i*3+2]=(rand()-.5)*116;}
const snowGeo=new THREE.BufferGeometry();snowGeo.setAttribute('position',new THREE.BufferAttribute(points,3));
const snow=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xb8e5f4,size:.20,opacity:.46,transparent:true,depthWrite:false}));
snow.frustumCulled=false;scene.add(snow);

let driving=false, speed=0, yaw=.46, mode=0, scanned=0, scanAge=99, running=true;
let camInit=true, elapsed=0, sim=0,last=performance.now(), lastHud=0, frameEMA=.034, perfAge=0, toastTimer=0, flashTimer=0;
const saveKey='polar-night-drive/v1';
function readSave(){
 try{
  const raw=JSON.parse(localStorage.getItem(saveKey)||'{}')||{};
  const ids=Array.isArray(raw.ids)?masts.filter(b=>raw.ids.includes(b.id)).map(b=>b.id):[];
  const duration=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e7?n:0;
  return {ids,seconds:duration(raw.seconds),best:duration(raw.best)};
 }catch{return {ids:[],seconds:0,best:0};}
}
const restored=readSave();
let missionSeconds=restored.seconds,best=restored.best,saveAge=0;
function storeSave(){
 try{localStorage.setItem(saveKey,JSON.stringify({ids:masts.filter(b=>b.done).map(b=>b.id),seconds:missionSeconds,best}));}catch{}
}
function applyBeacon(b,done){
 b.done=done;b.light.color.set(done?0xc6e9ff:0x7effdb);b.beam.visible=!done;b.ring.material.opacity=done?.28:.72;
 if(done)b.ring.scale.setScalar(1);
}
for(const b of masts)applyBeacon(b,restored.ids.includes(b.id));
scanned=restored.ids.length;
if(scanned){
 $('enter-label').textContent=scanned===3?'继续自由驾驶':'继续勘探';
 $('save-note').textContent='本机进度：'+scanned+' / '+masts.length+' 座信标';
}
function clockStr(t){
 const sec=Math.floor(t);
 return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
}
let audio, osc, tone, master, muted=false;
const aim=new THREE.Vector3(), dest=new THREE.Vector3(), cf=new THREE.Vector3(), follow=new THREE.Vector3();
const keys=Object.create(null), pointer=new Map(), keymap={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
car.position.set(7,height(7,17),17);
function resize(){camera.aspect=innerWidth/innerHeight;camera.fov=innerWidth/innerHeight<.75?65:53;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);}
addEventListener('resize',resize);resize();
function message(txt){$('toast').textContent=txt;$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2300);}
function active(key){return !!keys[key]||[...pointer.values()].some(b=>b.dataset.key===key)}
function release(event){const b=pointer.get(event.pointerId);pointer.delete(event.pointerId);if(b&&!Array.from(pointer.values()).includes(b))b.classList.remove('down')}
for(const b of document.querySelectorAll('[data-key]')){
 b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);pointer.set(e.pointerId,b);b.classList.add('down')});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,release);
}
function clearInput(){pointer.clear();for(const k of Object.keys(keys))delete keys[k];document.querySelectorAll('.down').forEach(b=>b.classList.remove('down'));}
addEventListener('blur',clearInput);
addEventListener('pagehide',storeSave);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&driving)storeSave();clearInput();last=performance.now();if(audio&&master){if(document.hidden)master.gain.value=0;else setVolume();}});
function audioStart(){
 if(audio){audio.resume().catch(()=>{});return;}
 const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
 try{audio=new AC();osc=audio.createOscillator();tone=audio.createBiquadFilter();master=audio.createGain();tone.type='lowpass';tone.frequency.value=170;
 osc.type='sawtooth';osc.frequency.value=38;osc.connect(tone);tone.connect(master);master.connect(audio.destination);master.gain.value=0;osc.start();setVolume();audio.resume().catch(()=>{});}catch{}
}
function setVolume(){if(master)master.gain.setTargetAtTime(!muted&&driving?.033:0,audio.currentTime,.18);}
function beep(){
 if(!audio||muted||!master)return;try{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;o.frequency.setValueAtTime(380,t);o.frequency.exponentialRampToValueAtTime(870,t+.18);g.gain.setValueAtTime(.07,t);g.gain.exponentialRampToValueAtTime(.001,t+.27);o.connect(g);g.connect(audio.destination);o.start();o.stop(t+.28);}catch{}
}
$('mute').addEventListener('click',()=>{muted=!muted;$('mute').textContent=muted?'开声音':'静音';$('mute').setAttribute('aria-pressed',String(muted));setVolume();});
function getTarget(){return masts.filter(b=>!b.done).sort((a,b)=>dist(a)-dist(b))[0]}
function dist(b){return Math.hypot(b.x-car.position.x,b.z-car.position.z);}
function scan(){
 if(!driving)return;
 const b=getTarget();
 if(!b){message('三座信标均已恢复');return;}
 if(dist(b)>14){message('靠近「'+b.name+'」至 14 米内再扫描');return;}
 applyBeacon(b,true);scanned++;
 if(scanned===masts.length&&missionSeconds>0&&(!best||missionSeconds<best))best=missionSeconds;
 storeSave();
 ice.material.uniforms.scanCenter.value.set(b.x,b.z);scanAge=0;beep();
 $('flash').classList.add('on');clearTimeout(flashTimer);flashTimer=setTimeout(()=>$('flash').classList.remove('on'),130);
 message(scanned===3?'任务完成 · 三座信标均已恢复':'已恢复 '+b.name);hud();
}
function reset(){
 speed=0;yaw=.46;car.position.set(7,height(7,17),17);camInit=true;clearInput();message('已返回营地，保留扫描进度');hud();
}
function replay(){
 if(scanned!==masts.length)return;
 for(const b of masts)applyBeacon(b,false);
 scanned=0;missionSeconds=0;saveAge=0;storeSave();
 reset();message('新任务已开始 · 最佳用时保留');
 $('forward-focus').focus({preventScroll:true});
}
function cameraMode(){if(!driving)return;mode=(mode+1)%3;message(['跟车镜头','低空镜头','高位镜头'][mode]);}
function enter(){if(driving)return;driving=true;document.body.classList.add('driving');$('cover').hidden=true;$('hud').hidden=false;audioStart();setVolume();hud();message(scanned===masts.length?'任务已完成，可自由驾驶或再玩一局':'按住油门，朝绿色信标开过去');}
$('enter').addEventListener('click',enter);$('cam').addEventListener('click',cameraMode);$('scan').addEventListener('click',scan);$('reset').addEventListener('click',reset);$('replay').addEventListener('click',replay);
addEventListener('keydown',e=>{if(keymap[e.code]&&driving){e.preventDefault();keys[keymap[e.code]]=true;}if(e.repeat)return;if(e.code==='KeyE')scan();if(e.code==='KeyC')cameraMode();if(e.code==='KeyR'&&driving)reset();});
addEventListener('keyup',e=>{if(keymap[e.code])keys[keymap[e.code]]=false;});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();running=false;clearInput();$('error').textContent='图形连接暂时中断，正在等待恢复。';$('error').hidden=false;});
canvas.addEventListener('webglcontextrestored',()=>{running=true;last=performance.now();$('error').hidden=true;});
function hud(){
 const target=getTarget();
 $('speed').textContent=String(Math.round(Math.abs(speed)*2.75)).padStart(2,'0');
 $('count').textContent='信标 '+scanned+' / '+masts.length;
 $('clock').textContent=target?'用时 '+clockStr(missionSeconds):'完成 '+clockStr(missionSeconds)+(best?' · 最佳 '+clockStr(best):'');
 $('replay').hidden=!!target;
 $('mission').textContent=target?target.name:'任务完成';
 $('range').textContent=target?(dist(target)<=14?'已到达 · 点「扫描」':'距最近信标 '+Math.round(dist(target))+' 米'):'可以继续自由驾驶';
 $('scan').disabled=!target;
 $('scan').textContent=scanned===3?'已完成':'扫描';
}
function projectTarget(){
 const b=getTarget(), tag=$('reticle');
 if(!b){tag.hidden=true;return;}
 tag.hidden=false;
 const pos=cf.set(b.x,6,b.z); const view=follow.copy(pos).sub(camera.position).dot(camera.getWorldDirection(aim));
 pos.project(camera);
 let x=pos.x,y=pos.y;
 if(view<0){x=x>=0?-1:1;y=0;}
 const px=clamp((x*.5+.5)*innerWidth,45,innerWidth-45),py=clamp((.5-y*.5)*innerHeight,115,innerHeight*.70);
 tag.style.transform='translate('+px+'px,'+py+'px) translate(-50%,-50%)';
 $('mark').textContent=(view<0?'回转 · ':'')+Math.round(dist(b))+' m';
}
function tick(ms){
 requestAnimationFrame(tick);
 const dt=Math.min(.12,Math.max(.001,(ms-last)/1000));last=ms;
 if(!running||document.hidden)return;
 frameEMA=frameEMA*.94+dt*.06;perfAge+=dt;
 if(perfAge>3&&frameEMA>.053&&ratio>.69){ratio=Math.max(.68,ratio-.12);renderer.setPixelRatio(Math.min(devicePixelRatio||1,ratio));resize();perfAge=0;}
 elapsed+=dt;time.value=elapsed;
 if(driving){
  if(scanned<masts.length){missionSeconds+=dt;saveAge+=dt;if(saveAge>=4){storeSave();saveAge=0;}}
  const throttle=active('forward')?1:0,brake=active('back')?1:0,steer=(active('left')?1:0)-(active('right')?1:0);
  const was=speed;
  speed=clamp(speed+dt*(throttle*13-brake*(speed>1?28:8)),-8,30);
  if(!throttle&&!brake)speed*=Math.exp(-dt*.83);
  if(throttle&&brake)speed*=Math.exp(-dt*5);
  yaw+=steer*dt*1.56*clamp(Math.abs(speed)/7,.15,1)*(speed<0?-1:1);
  const x=car.position.x-Math.sin(yaw)*speed*dt,z=car.position.z-Math.cos(yaw)*speed*dt;
  if(Math.abs(x)<169&&z>-305&&z<145&&!obstacles.some(o=>Math.hypot(o.x-x,o.z-z)<o.r)){car.position.x=x;car.position.z=z}else{
    if(Math.abs(was)>8&&sim>2){message('碰到冰脊 · 倒车绕开');sim=0;}
    speed*=.25;
  }
  sim+=dt;car.position.y=height(car.position.x,car.position.z);
  car.rotation.set(0,yaw,steer*clamp(speed*.005,-.09,.09));
  for(const w of wheels){w.pivot.rotation.x-=speed*dt/0.65;w.pivot.rotation.y=w.front?steer*.22:0;}
  const beh=mode===1?7.5:mode===2?14:10.5,elev=mode===1?2.65:mode===2?12:5.6;
  dest.set(car.position.x+Math.sin(yaw)*beh,car.position.y+elev,car.position.z+Math.cos(yaw)*beh);
  camera.position.lerp(dest,camInit?1:1-Math.exp(-dt*5));camInit=false;
  camera.lookAt(car.position.x-Math.sin(yaw)*10,car.position.y+2.2,car.position.z-Math.cos(yaw)*10);
  if(audio&&osc){osc.frequency.setTargetAtTime(35+Math.abs(speed)*2+(throttle?8:0),audio.currentTime,.07);tone.frequency.setTargetAtTime(155+Math.abs(speed)*7,audio.currentTime,.12);}
  if(elapsed-lastHud>.10){hud();lastHud=elapsed;}
  projectTarget();
 }else{
  car.rotation.y=-.32;
  let portrait=camera.aspect<.77;
  camera.position.set((portrait?3:-4)+Math.sin(elapsed*.22)*.8,portrait?8:7.4,portrait?39:37);
  camera.lookAt(portrait?4:5,portrait?9.8:7.4,-72);
 }
 scanAge+=dt;ice.material.uniforms.scanTime.value=scanAge;ice.material.uniforms.carPos.value.copy(car.position);ice.material.uniforms.heading.value.set(-Math.sin(yaw),-Math.cos(yaw));
 for(const b of masts){if(!b.done){b.ring.material.opacity=.30+.38*(.5+.5*Math.sin(elapsed*2.1));b.ring.scale.setScalar(1+.17*Math.sin(elapsed*2));}}
 snow.position.set(camera.position.x+(elapsed*.34)%8,Math.max(0,camera.position.y-5),camera.position.z);
 for(let i=0;i<flakes;i++){const k=i*3+1;points[k]-=dt*(1.35+(i%7)*.19);if(points[k]<0)points[k]+=43;}
 snowGeo.attributes.position.needsUpdate=true;
 renderer.render(scene,camera);
}
requestAnimationFrame(tick);
})();
