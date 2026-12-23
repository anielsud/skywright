// Real ground pieces of every place, as the browser's build of the kernel is handed them and what it makes of each, a file a piece:
// layout_test.cpp's input. node --import ./tools/test/node/setup.mjs kern/native/dump.mjs DIR (check.sh)
const R=process.cwd()+'/',out=process.argv[2];
const fs=await import('fs');
const src=fs.readFileSync(R+'kern/native/layout_test.cpp','utf8');
const SIZE=JSON.parse('['+src.match(/SIZE\[80\] = \{([^}]*)\}/)[1]+']');
const {chunksOf,jobOf}=await import(R+'tools/test/layoutkern.js');
const {hiGrid}=await import(R+'tools/test/layoutcheck.js');
const LK=await import(R+'src/layout/layoutK.js');
const F=fs.readFileSync(R+'kern/chunk.h','utf8').match(/struct Job \{ double ([^;]*);/)[1].split(', '),ADDR='rk rn r0 rd rh su jx jg jp G eg PX PZ kinds E ks kf bis walls eW eE eS eN clR trig'.split(' ').map((n)=>F.indexOf(n));if(F.length!==72||ADDR.includes(-1))throw Error('fields');
const I=WebAssembly.Instance;let cur=null;WebAssembly.Instance=new Proxy(I,{construct(t,a){const i=new t(...a),x=i.exports;if(!x.layoutJob)return i;return {exports:new Proxy({},{get:(_,k)=>k!=='layoutRun'?x[k]:()=>{const h=x.heap()>>>0,m=x.memory.buffer,job=new Uint8Array(m.slice(x.layoutJob()>>>0,(x.layoutJob()>>>0)+576)),JD=new Float64Array(job.buffer),top=Math.max(...ADDR.map((i)=>JD[i])),img=new Uint8Array(m.slice(h,Math.min(m.byteLength,top+(1<<20))));
const r=x.layoutRun();
const M=x.memory.buffer,O=new Uint32Array(M,x.layoutOut()>>>0,160),P=[];P.push(new Uint8Array(new Uint32Array([h,img.length]).buffer),job,img);for(let s=0;s<80;s++){const c=O[s*2+1];P.push(new Uint8Array(new Uint32Array([c]).buffer),new Uint8Array(M.slice(O[s*2],O[s*2]+c*SIZE[s])));}if(r)fs.writeFileSync(cur,Buffer.concat(P));return r;}})};}});
for(const place of ['nyc','lauterbrunnen','canyon','islands']){const {dir,ix,list}=chunksOf(place,6),H=hiGrid(place);for(const level of ['fine','coarse'])for(const e of list){if(level==='fine'&&e.file&&!e.pm)continue;cur=`${out}/${place}_${e.ix}_${e.iz}_${level}`;LK.layoutK(jobOf(place,dir,ix,e,level,H));}}
