/*
 * NASA/Goddard Space Flight Center Scientific Visualization Studio.
 * Gaia DR2 ESA/Gaia/DPAC. LROC color from NASA’s Scientific Visualization Studio.
 * Materials from Poly Haven, CC0. Credits and map sources in ASSETS.md.
 */
// Packed surface data is numerical, not sRGB. RG = signed normal slopes,
// B = relief from diffuse and ambient occlusion (roughness on asphalt).
// standalone.cjs replaces only these local URLs in the published edition.
const Scans=(()=>{
 'use strict';
 const urls=window.__scanUrls||{};
 function load(renderer){
  const loader=new THREE.TextureLoader();
  const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const uniforms={},pending=[];
  for(const [name,url] of Object.entries(urls)){
   const sky=name==='starsMap'||name==='moonMap';
   const value=sky?(name==='starsMap'?0:185):128;
   const flat=new THREE.DataTexture(new Uint8Array([value,value,value,255]),1,1);
   flat.needsUpdate=true;
   const slot=uniforms[name]={value:flat};
   pending.push(new Promise(done=>{
    loader.load(url,map=>{
     map.name=name;
     map.wrapS=THREE.RepeatWrapping;
     map.wrapT=sky?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;
     map.colorSpace=THREE.NoColorSpace;
     map.anisotropy=sky?2:anisotropy;
     slot.value=map;flat.dispose();done();
    },undefined,()=>{console.warn('Fallback material for '+name);done();});
   }));
  }
  return {uniforms,ready:Promise.all(pending)};
 }
 return {load};
})();
