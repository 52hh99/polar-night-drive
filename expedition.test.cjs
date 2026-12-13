'use strict';
const assert=require('node:assert/strict');
const {routes,camp,normalize,next,attempt}=require('./expedition.js');
assert.deepEqual(normalize(routes.classic,{ids:['rift','fake','rift'],seconds:5,best:19}).ids,['rift']);
assert.equal(normalize(routes.classic,{pose:{x:500,z:0,yaw:0}}).pose,null);
assert.deepEqual(normalize(routes.ridge,{ids:['wind','sky']}).ids,['wind']);
assert.equal(next(routes.ridge,[],-115,-193).id,'wind');
let s=routes.ridge.stops[0];
assert.equal(attempt(routes.ridge,[],s.x,s.z,3).reason,'moving');
assert.deepEqual(attempt(routes.ridge,[],s.x,s.z,0).ids,['wind']);
const rescue=routes.rescue;
assert.notEqual(next(rescue,[],camp.x,camp.z).id,'camp');
assert.deepEqual(normalize(rescue,{ids:['camp','crate-east']}).ids,['crate-east']);
const cargo=['crate-east','crate-north'];
assert.equal(attempt(rescue,cargo,camp.x,camp.z-16,0).reason,'range');
assert.equal(attempt(rescue,cargo,camp.x,camp.z,3).reason,'moving');
assert.equal(attempt(rescue,cargo,camp.x,camp.z,0).finished,true);
assert.equal(attempt(rescue,[...cargo,'camp'],0,0,0).reason,'complete');
for(const [id,r] of Object.entries(routes)){
 let ids=[];
 for(const point of r.stops){
  const a=attempt(r,ids,point.x,point.z,0);
  assert.equal(a.reason,'ok',id+': '+point.id);
  ids=a.ids;
 }
 assert.equal(ids.length,r.stops.length);
}
console.log('PASS: all routes, range/speed, return-to-camp, save migration and validation');
