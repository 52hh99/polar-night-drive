(function(root){
'use strict';
const camp={id:'camp',name:'极光营地',x:7,z:17,radius:15};
const station=(id,name,x,z)=>({id,name,x,z,radius:14});
const routes={
 classic:{name:'信标巡检',verb:'扫描',intro:'自由探索，扫描三座观测信标。',stops:[station('rift','裂冰站',-34,-66),station('blue','蓝晶站',64,-151),station('horizon','远穹站',4,-237)]},
 ridge:{name:'山脊观测',verb:'采样',intro:'沿橙色路标，依次停车采集气象数据。',ordered:true,stop:true,stops:[station('wind','风口测风点',-62,-58),station('snow','背风雪尺',-99,-122),station('sky','高脊气象站',-115,-193)]},
 rescue:{name:'冰湖补给',verb:'装载',intro:'回收两处补给箱，再开车送回营地。',return:true,stop:true,stops:[station('crate-east','东岸补给箱',51,-68),station('crate-north','北岸补给箱',93,-163),camp]}
};
const time=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e7?n:0;
function normalize(route,raw){
 raw=raw&&typeof raw==='object'?raw:{};
 const list=Array.isArray(raw.ids)?raw.ids:[];
 let ids=route.stops.filter(b=>list.includes(b.id)).map(b=>b.id);
 if(route.ordered){const gap=route.stops.findIndex(b=>!ids.includes(b.id));if(gap>=0)ids=ids.slice(0,gap);}
 if(route.return&&ids.length!==route.stops.length)ids=ids.filter(x=>x!==camp.id);
 const p=raw.pose;
 const pose=p&&Number.isFinite(p.x)&&Math.abs(p.x)<169&&Number.isFinite(p.z)&&p.z>-305&&p.z<145&&Number.isFinite(p.yaw)?{x:p.x,z:p.z,yaw:p.yaw}:null;
 return {ids,seconds:time(raw.seconds),best:time(raw.best),pose};
}
function next(route,ids,x,z){
 let left=route.stops.filter(b=>!ids.includes(b.id));
 if(route.return&&left.length>1)left=left.filter(b=>b.id!==camp.id);
 if(route.ordered)return left[0];
 return left.reduce((best,b)=>!best||Math.hypot(x-b.x,z-b.z)<Math.hypot(x-best.x,z-best.z)?b:best,null) || undefined;
}
function attempt(route,ids,x,z,speed){
 const target=next(route,ids,x,z);
 if(!target)return {reason:'complete'};
 if(Math.hypot(x-target.x,z-target.z)>target.radius)return {reason:'range',target};
 if(route.stop&&Math.abs(speed)>1.8)return {reason:'moving',target};
 return {reason:'ok',target,ids:[...ids,target.id],finished:ids.length+1===route.stops.length};
}
const api={routes,camp,normalize,next,attempt};
if(typeof module==='object')module.exports=api;else root.Expedition=api;
})(globalThis);
