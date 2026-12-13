(() => {
'use strict';
const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const {routes,camp,normalize,next,attempt}=Expedition;
const canvas=$('scene');
let renderer;
try { renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false}); }
catch { $('error').hidden=false;$('error').textContent='当前浏览器没有可用的 WebGL 2。请试试更新后的 Chrome 或 Edge。';$('enter').disabled=true;return; }
const low=matchMedia('(pointer: coarse)').matches||innerWidth<720;
let ratio=low?.9:1.15,quality='auto';
try{const q=localStorage.getItem('polar-quality');if(['auto','low','high'].includes(q))quality=q;}catch{}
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
const time={value:0}, detailLevel={value:1};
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
const height=(x,z)=>{
 const cross=(x+112)*.029,along=(z+143)*.009;
 const ridge=6.9*Math.exp(-cross*cross-along*along)*(1+.19*Math.cos(z*.09));
 return -.2+.27*Math.sin(x*.052)*Math.cos(z*.034)+.12*Math.sin((x+z)*.078)+ridge;
};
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
 uniforms:{t:time,quality:detailLevel,cracks:{value:makeCrackMap()},carPos:{value:new THREE.Vector3()},heading:{value:new THREE.Vector2(0,-1)},scanCenter:{value:new THREE.Vector2()},scanTime:{value:99}},vertexShader:vert,fragmentShader:`
 varying vec3 w;uniform vec3 carPos;uniform vec2 heading,scanCenter;uniform float t,scanTime,quality;uniform sampler2D cracks;${noise}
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
 vec2 camp=p-vec2(19.,9.);
 float amber=exp(-dot(camp*vec2(.6,1.),camp*vec2(.6,1.))*.007);
 c+=amber*vec3(.41,.19,.059)*(1.-frost*.44);
 if(quality>.5&&dist<135.){
  float scuff=n(p*vec2(.15,1.8)+detail*.5);
  float grain=smoothstep(.55,.87,scuff)*(.32+.68*frost);
  c+=vec3(.16,.27,.34)*grain*(1.-smoothstep(34.,135.,dist));
  c+=vec3(.07,.18,.24)*fissure*sheen*(1.-smoothstep(24.,108.,dist));
 }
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
// Warm expedition camp, outside the spawn corridor.
const depot=new THREE.Group();depot.position.set(21,height(21,11),11);scene.add(depot);
const wall=new THREE.MeshStandardMaterial({color:0x334e60,metalness:.24,roughness:.66});
const snowcap=new THREE.MeshStandardMaterial({color:0xc7dfe9,roughness:.86});
const warm=new THREE.MeshBasicMaterial({color:0xffca76});
const darkGlass=new THREE.MeshStandardMaterial({color:0x553b30,emissive:0x8d4018,emissiveIntensity:.48,roughness:.42});
for(const [x,z,sx,sz] of [[0,0,12,7],[10,-6,7,5]]){
 box(depot,dark,x,.33,z,sx+.8,.68,sz+.75);
 box(depot,wall,x,2.13,z,sx,3.5,sz);
 box(depot,snowcap,x,4.02,z,sx+.55,.32,sz+.52);
 box(depot,accents,x,3.45,z-sz*.502,sx,.12,.10);
 for(const wx of [-.29,0,.29]){
  box(depot,dark,x+sx*wx,2.37,z-sz*.506,1.64,1.21,.12);
  box(depot,warm,x+sx*wx,2.37,z-sz*.518,1.45,1.02,.06);
  box(depot,darkGlass,x+sx*wx,2.37,z-sz*.526,.075,1.03,.04);
 }
 box(depot,dark,x+sx*.46,4.64,z+.9,.36,1.28,.42);
 obstacles.push({x:21+x,z:11+z,r:Math.max(sx,sz)*.48});
}
box(depot,steel,0,6,0,.22,4.1,.24);box(depot,warm,0,8.03,0,.45,.26,.44);
const guide=new THREE.Group();scene.add(guide);const guideGlow=new THREE.MeshBasicMaterial({color:0xffba57});
for(const [x,z] of [[-14,-13],[-31,-30],[-47,-49],[-71,-74],[-82,-93],[-95,-110],[-104,-148],[-110,-176]]){
 const y=height(x,z);box(guide,dark,x,y+.53,z,.11,1.1,.11);box(guide,guideGlow,x,y+1.04,z,.35,.26,.16);
}
const visualStops={};
for(const [routeId,route] of Object.entries(routes))for(const b of route.stops){
 if(b.id==='camp')continue;
 const g=new THREE.Group();g.position.set(b.x,height(b.x,b.z),b.z);scene.add(g);
 const isCrate=routeId==='rescue', color=routeId==='ridge'?0xffba57:isCrate?0x79acff:0x7effdb;
 const light=new THREE.MeshBasicMaterial({color});
 box(g,dark,0,.19,0,5.4,.39,4.5);
 if(isCrate){
  box(g,wall,0,.86,0,2.52,1.35,1.85);
  for(const off of [-.85,.85])box(g,steel,off,1.56,0,.23,.14,1.91);
  box(g,light,0,1.59,0,.48,.13,1.03);box(g,light,0,2.18,0,.22,1.1,.22);
 }else{
  box(g,steel,0,1.04,0,1.62,1.3,1.62);box(g,dark,0,3.52,0,.25,4.1,.25);
  box(g,light,0,5.55,0,.78,.44,.78);
  if(routeId==='ridge'){
   const dish=new THREE.Mesh(new THREE.ConeGeometry(1.05,.46,8,1,true),steel);
   dish.position.set(0,5.5,0);dish.rotation.z=.92;g.add(dish);
  }
 }
 const ring=new THREE.Mesh(new THREE.TorusGeometry(3.2,.055,5,28),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.72}));
 ring.rotation.x=-Math.PI/2;ring.position.y=.57;g.add(ring);
 const beam=new THREE.Mesh(new THREE.CylinderGeometry(.17,.56,16,7,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.14,blending:THREE.AdditiveBlending,depthWrite:false}));
 beam.position.y=10.6;g.add(beam);
 visualStops[b.id]={g,light,ring,beam,color,routeId};
}
const flakes=low?270:510,points=new Float32Array(flakes*3);
for(let i=0;i<flakes;i++){points[i*3]=(rand()-.5)*116;points[i*3+1]=rand()*43;points[i*3+2]=(rand()-.5)*116;}
const snowGeo=new THREE.BufferGeometry();snowGeo.setAttribute('position',new THREE.BufferAttribute(points,3));
const snow=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xb8e5f4,size:.20,opacity:.46,transparent:true,depthWrite:false}));
snow.frustumCulled=false;scene.add(snow);

let driving=false, speed=0, yaw=.46, mode=0, scanAge=99, running=true;
let camInit=true, elapsed=0, sim=0,last=performance.now(), lastHud=0, frameEMA=.034, perfAge=0, toastTimer=0, flashTimer=0;
const saveKey='polar-night-drive/v2';
let profile={};
try{
 const x=JSON.parse(localStorage.getItem(saveKey)||'{}');
 if(x&&typeof x==='object'&&!Array.isArray(x))profile=x;
 if(!profile.classic)profile.classic=JSON.parse(localStorage.getItem('polar-night-drive/v1')||'{}');
}catch{}
let activeId=Object.hasOwn(routes,profile.selected)?profile.selected:'classic';
let activeRoute=routes[activeId], state=normalize(activeRoute,profile[activeId]),saveAge=0;
function storeSave(){
 const pose={x:car.position.x,z:car.position.z,yaw};
 profile[activeId]={...state,pose};profile.selected=activeId;
 try{localStorage.setItem(saveKey,JSON.stringify(profile));}catch{}
}
function updateStopVisuals(){
 for(const [id,m] of Object.entries(visualStops)){
  const done=state.ids.includes(id);
  m.g.visible=m.routeId===activeId;m.beam.visible=!done;
  m.light.color.set(done?0xc6e9ff:m.color);m.ring.material.opacity=done?.28:.72;
  if(done)m.ring.scale.setScalar(1);
 }
 guide.visible=activeId==='ridge';
}
function setPosition(x,z,a){
 speed=0;yaw=a;car.position.set(x,height(x,z),z);camInit=true;
}
function restorePosition(){
 const p=state.pose;
 if(p&&!obstacles.some(o=>Math.hypot(o.x-p.x,o.z-p.z)<o.r))setPosition(p.x,p.z,p.yaw);
 else setPosition(camp.x,camp.z,.46);
}
function updateMenu(){
 for(const b of document.querySelectorAll('[data-route]'))b.setAttribute('aria-pressed',String(b.dataset.route===activeId));
 $('route-note').textContent=activeRoute.intro;
 $('enter-label').textContent=state.ids.length===activeRoute.stops.length?'继续自由驾驶':state.ids.length?'继续任务':'出发';
 $('save-note').textContent=state.ids.length?'本机进度：'+state.ids.length+' / '+activeRoute.stops.length:'';
}
function selectRoute(id){
 if(driving||!Object.hasOwn(routes,id)||id===activeId)return;
 storeSave();activeId=id;activeRoute=routes[id];state=normalize(activeRoute,profile[id]);saveAge=0;
 restorePosition();updateStopVisuals();updateMenu();rebuildMap();storeSave();
}
function clockStr(t){
 const sec=Math.floor(t);
 return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
}
let audio, osc, tone, master, muted=false;
const aim=new THREE.Vector3(), dest=new THREE.Vector3(), cf=new THREE.Vector3(), follow=new THREE.Vector3();
const keys=Object.create(null), pointer=new Map(), keymap={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
restorePosition();updateStopVisuals();updateMenu();
for(const b of document.querySelectorAll('[data-route]'))b.addEventListener('click',()=>selectRoute(b.dataset.route));
function resize(){camera.aspect=innerWidth/innerHeight;camera.fov=innerWidth/innerHeight<.75?65:53;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);}
addEventListener('resize',resize);resize();
function qualityRefresh(){
 ratio=quality==='low'?.72:quality==='high'?1.26:(low?.9:1.15);
 detailLevel.value=quality==='low'?0:1;
 snowGeo.setDrawRange(0,quality==='low'?Math.floor(flakes*.50):flakes);
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,ratio));resize();
 $('quality').textContent='画质：'+({auto:'自动',low:'流畅',high:'精细'}[quality]);
}
$('quality').addEventListener('click',()=>{quality=({auto:'low',low:'high',high:'auto'}[quality]);try{localStorage.setItem('polar-quality',quality);}catch{}qualityRefresh();});
qualityRefresh();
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
function getTarget(){return next(activeRoute,state.ids,car.position.x,car.position.z)}
function dist(b){return Math.hypot(b.x-car.position.x,b.z-car.position.z);}
function actionLabel(b){return b?.id==='camp'?'交付':activeRoute.verb;}
function scan(){
 if(!driving)return;
 const res=attempt(activeRoute,state.ids,car.position.x,car.position.z,speed);
 const b=res.target,verb=actionLabel(b);
 if(res.reason==='complete'){message('任务已完成');return;}
 if(res.reason==='range'){message('靠近「'+b.name+'」至 '+b.radius+' 米内再'+verb);return;}
 if(res.reason==='moving'){message('刹停后再'+verb);return;}
 state.ids=res.ids;
 if(res.finished&&state.seconds>0&&(!state.best||state.seconds<state.best))state.best=state.seconds;
 updateStopVisuals();storeSave();
 ice.material.uniforms.scanCenter.value.set(b.x,b.z);scanAge=0;beep();
 $('flash').classList.add('on');clearTimeout(flashTimer);flashTimer=setTimeout(()=>$('flash').classList.remove('on'),130);
 message(res.finished?'任务完成 · '+activeRoute.name:'已'+verb+' · '+b.name);hud();
}
function reset(){
 if(activeRoute.return&&state.ids.length>0&&getTarget()){message('车上有补给，请开回营地交付');return;}
 setPosition(camp.x,camp.z,.46);clearInput();storeSave();message('已返回营地，任务进度保留');hud();
}
function replay(){
 if(getTarget())return;
 state=normalize(activeRoute,{best:state.best});saveAge=0;
 setPosition(camp.x,camp.z,.46);clearInput();updateStopVisuals();storeSave();hud();message('新任务已开始 · 最佳用时保留');
 $('forward-focus').focus({preventScroll:true});
}
function showMenu(){
 if(!driving)return;
 storeSave();driving=false;clearInput();document.body.classList.remove('driving');$('cover').hidden=false;$('hud').hidden=true;updateMenu();setVolume();
 $('enter').focus({preventScroll:true});
}
function cameraMode(){if(!driving)return;mode=(mode+1)%3;message(['跟车镜头','低空镜头','高位镜头'][mode]);}
function enter(){
 if(driving)return;driving=true;camInit=true;document.body.classList.add('driving');$('cover').hidden=true;$('hud').hidden=false;
 audioStart();setVolume();rebuildMap();hud();message(getTarget()?activeRoute.intro:'任务已完成，可自由驾驶或再玩一局');
}
$('enter').addEventListener('click',enter);$('cam').addEventListener('click',cameraMode);$('scan').addEventListener('click',scan);$('reset').addEventListener('click',reset);$('replay').addEventListener('click',replay);$('menu').addEventListener('click',showMenu);
addEventListener('keydown',e=>{if(keymap[e.code]&&driving){e.preventDefault();keys[keymap[e.code]]=true;}if(e.repeat)return;if(e.code==='KeyE')scan();if(e.code==='KeyC')cameraMode();if(e.code==='KeyR'&&driving)reset();});
addEventListener('keyup',e=>{if(keymap[e.code])keys[keymap[e.code]]=false;});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();running=false;clearInput();$('error').textContent='图形连接暂时中断，正在等待恢复。';$('error').hidden=false;});
canvas.addEventListener('webglcontextrestored',()=>{running=true;last=performance.now();$('error').hidden=true;});
const mapXY=(x,z)=>[6+(x+169)/338*88,8+(z+305)/450*96];
const mapPins=new Map();
function rebuildMap(){
 const points=[camp,...activeRoute.stops.filter(b=>b.id!==camp.id)];
 $('map-pins').replaceChildren();mapPins.clear();
 $('map-trail').setAttribute('d',points.map((p,i)=>(i?'L':'M')+mapXY(p.x,p.z).join(' ')).join(' ')+(activeRoute.return?'Z':''));
 for(const b of points){
  const dot=document.createElementNS('http://www.w3.org/2000/svg','circle'),[x,y]=mapXY(b.x,b.z);
  dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('r',b.id==='camp'?3.4:2.8);
  $('map-pins').append(dot);mapPins.set(b.id,dot);
 }
}
function hud(){
 const target=getTarget(),verb=actionLabel(target),[mx,my]=mapXY(car.position.x,car.position.z);
 $('map-car').setAttribute('cx',mx);$('map-car').setAttribute('cy',my);
 for(const [id,dot] of mapPins)dot.setAttribute('class',target?.id===id?'target':state.ids.includes(id)?'done':'');
 $('speed').textContent=String(Math.round(Math.abs(speed)*2.75)).padStart(2,'0');
 $('count').textContent='进度 '+state.ids.length+' / '+activeRoute.stops.length;
 $('clock').textContent=target?'用时 '+clockStr(state.seconds):'完成 '+clockStr(state.seconds)+(state.best?' · 最佳 '+clockStr(state.best):'');
 $('replay').hidden=!!target;
 $('route-name').textContent=activeRoute.name;
 $('mission').textContent=target?target.name:'任务完成';
 $('range').textContent=target?(dist(target)<=target.radius?(activeRoute.stop&&Math.abs(speed)>1.8?'已到达 · 先刹停':'已到达 · 点「'+verb+'」'):Math.round(dist(target))+' 米 · '+verb):'可以继续自由驾驶';
 $('scan').disabled=!target;
 $('scan').textContent=target?verb:'已完成';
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
 const realDt=Math.max(.001,(ms-last)/1000),dt=Math.min(.12,realDt);last=ms;
 if(!running||document.hidden)return;
 frameEMA=frameEMA*.94+dt*.06;perfAge+=dt;
 if(quality==='auto'&&perfAge>3&&frameEMA>.053&&ratio>.69){ratio=Math.max(.68,ratio-.12);renderer.setPixelRatio(Math.min(devicePixelRatio||1,ratio));resize();perfAge=0;}
 elapsed+=dt;time.value=elapsed;
 if(driving){
  if(state.ids.length<activeRoute.stops.length){state.seconds+=realDt;saveAge+=realDt;if(saveAge>=4){storeSave();saveAge=0;}}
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
  const dx=Math.sin(yaw)*2,dz=Math.cos(yaw)*2,p=car.position;
  const pitch=clamp(Math.atan2(height(p.x-dx,p.z-dz)-height(p.x+dx,p.z+dz),4),-.42,.42);
  const roll=clamp(Math.atan2(height(p.x+dz,p.z-dx)-height(p.x-dz,p.z+dx),4),-.32,.32);
  car.rotation.set(pitch,yaw,roll+steer*clamp(speed*.005,-.09,.09),'YXZ');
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
  camera.position.set((portrait?6:4)+Math.sin(elapsed*.22)*.8,portrait?7.7:7.1,portrait?38:36);
  camera.lookAt(portrait?12:12,portrait?8.8:7.8,-64);
 }
 scanAge+=dt;ice.material.uniforms.scanTime.value=scanAge;ice.material.uniforms.carPos.value.copy(car.position);ice.material.uniforms.heading.value.set(-Math.sin(yaw),-Math.cos(yaw));
 for(const b of activeRoute.stops){const m=visualStops[b.id];if(m&&!state.ids.includes(b.id)){m.ring.material.opacity=.30+.38*(.5+.5*Math.sin(elapsed*2.1));m.ring.scale.setScalar(1+.17*Math.sin(elapsed*2));}}
 snow.position.set(camera.position.x+(elapsed*.34)%8,Math.max(0,camera.position.y-5),camera.position.z);
 for(let i=0;i<flakes;i++){const k=i*3+1;points[k]-=dt*(1.35+(i%7)*.19);if(points[k]<0)points[k]+=43;}
 snowGeo.attributes.position.needsUpdate=true;
 renderer.render(scene,camera);
}
requestAnimationFrame(tick);
})();
