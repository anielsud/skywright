// Real jobs of the stream workers' compiled code, as the browser's build is handed them and what it makes of each: linked_test.cpp's input, a file each and "list", their names.
//   laid_*     pieces of every place's ground (kern/layout.cpp): the job, the memory it points into, every array made
//   city       New York's tall groups and low tiles (kern/city.cpp): the calls made, what was put in before each, the answers
//   packed_*   packed files (kern/inflate.cpp) and what's in them
// node --import ./tools/test/node/setup.mjs kern/native/dump.mjs DIR (check.sh)
const R=process.cwd()+'/',out=process.argv[2];
const fs=await import('fs'),{gunzipSync}=await import('zlib');
const src=fs.readFileSync(R+'kern/native/linked_test.cpp','utf8'),nums=(re)=>JSON.parse('['+src.match(re)[1]+']');
const SIZE=nums(/SIZE\[80\] = \{([^}]*)\}/),CALLS=[...src.match(/#define CITY_CALLS\(X\) (.*)/)[1].matchAll(/X\((\w+)\)/g)].map((m)=>m[1]);
const {chunksOf,jobOf}=await import(R+'tools/test/layoutkern.js');
const {hiGrid}=await import(R+'tools/test/layoutcheck.js');
const LK=await import(R+'src/layout/layoutK.js');
const F=fs.readFileSync(R+'kern/chunk.h','utf8').match(/struct Job \{ double ([^;]*);/)[1].split(', '),ADDR='rk rn r0 rd rh su jx jg jp G eg PX PZ kinds E ks kf bis walls eW eE eS eN clR trig'.split(' ').map((n)=>F.indexOf(n));if(F.length!==72||ADDR.join()!==nums(/ADDR\[\] = \{([^}]*)\}/).join())throw Error('kern/chunk.h Job: its fields have changed (linked_test.cpp ADDR)');
const list=[],write=(n,b)=>{fs.writeFileSync(out+'/'+n,b);list.push(n);},u32=(...v)=>new Uint8Array(new Uint32Array(v).buffer);
let cur=null,city=null;
function layoutRun(x){
  const h=x.heap()>>>0,m=x.memory.buffer,job=new Uint8Array(m.slice(x.layoutJob()>>>0,(x.layoutJob()>>>0)+576)),JD=new Float64Array(job.buffer),top=Math.max(...ADDR.map((i)=>JD[i])),img=new Uint8Array(m.slice(h,Math.min(m.byteLength,top+(1<<20)))),was=new Uint32Array(m,x.layoutOut()>>>0,160);
  for(const s of [7,11,12])if(was[s*2])new Uint8Array(m,was[s*2],was[s*2+1]*SIZE[s]).fill(0); // (linked_test.cpp laid)
  const r=x.layoutRun(),M=x.memory.buffer,O=new Uint32Array(M,x.layoutOut()>>>0,160),P=[u32(h,img.length),job,img];
  for(let s=0;s<80;s++){const c=O[s*2+1];P.push(u32(c),new Uint8Array(M.slice(O[s*2],O[s*2]+c*SIZE[s])));}
  if(r&&cur)write(cur,Buffer.concat(P));return r;
}
// ---- the city's calls: each as numbers (linked_test.cpp city)
const KEYS=new Function(fs.readFileSync(R+'src/cityKern.js','utf8').match(/^const BUFS[\s\S]*?(?=^const TYPES)/m)[0]+'return KEYS;')(),BYTES=[1,1,2,2,4,4,4,8];
function cityCall(x,name,args){
  const C=city,num=(...v)=>C.P.push(new Uint8Array(Float64Array.from(v).buffer)),bytes=(p,n)=>{C.P.push(new Uint8Array(x.memory.buffer.slice(p,p+n)),new Uint8Array((8-n%8)%8));};
  for(const b of C.fresh){num(2,b.id,b.n);bytes(b.p,b.n);}C.fresh.length=0; // (what was put into the room given since the last call)
  if(name==='cityOut'){
    const at=x.cityOut()>>>0,n=x.cityOutN(),D=new Float64Array(x.memory.buffer,at,n),A=[];
    for(let i=0;i<n;)switch(D[i++]){case 0:case 6:case 9:case 11:i++;break;case 2:case 3:case 4:case 5:break;case 7:i+=1+D[i];break;case 10:i+=1+KEYS[D[i]].length;break;case 12:A.push([i+1,D[i],D[i+2],D[i+1]]);i+=3;break;default:throw Error('not a value at '+(i-1));}
    num(3,n,A.length);for(const [i,t,c,p] of A){num(i,t,c);bytes(p,c*BYTES[t]);}bytes(at,n*8);C.answers++;return at;
  }
  const f=CALLS.indexOf(name);if(f<0){if(!/^city(OutN|LyPts|LyN|WpPts|WpN|Missed|Work)$/.test(name))throw Error('linked_test.cpp CITY_CALLS: '+name);return x[name](...args);}
  num(1,f,args.length,...args.flatMap((a)=>[C.at.get(a)?.id??-1,Number(a)]));const r=x[name](...args);
  const n={cityKeep:1,cityJob:1,cityRoom:1,cityStreets:80}[name];if(n){const b={id:C.n++,p:r>>>0,n:args[0]*n};C.at.set(b.p,b);C.fresh.push(b);}return r;
}
const I=WebAssembly.Instance;WebAssembly.Instance=new Proxy(I,{construct(t,a){const i=new t(...a),x=i.exports;if(!x.layoutJob)return i;return {exports:new Proxy({},{get:(_,k)=>k==='layoutRun'?()=>layoutRun(x):city&&/^city/.test(k)?(...v)=>cityCall(x,k,v):x[k]})};}});

for(const place of ['nyc','lauterbrunnen','canyon','islands']){const {dir,ix,list:L}=chunksOf(place,6),H=hiGrid(place);for(const level of ['fine','coarse'])for(const e of L){if(level==='fine'&&e.file&&!e.pm)continue;cur=`laid_${place}_${e.ix}_${e.iz}_${level}`;LK.layoutK(jobOf(place,dir,ix,e,level,H));}}cur=null;

// ---- some of the tallest groups and the fullest low tiles, on made-up ground (tools/test/citykern.js), the setbacks the baked ones
const {CityKern,tapeFlat}=await import(R+'src/cityKern.js'),{openSetbacks,tapeOf}=await import(R+'src/setbackTapes.js'),{facadeTable}=await import(R+'src/facades.js');
{ const D='assets/real/nyc/',z=gunzipSync(fs.readFileSync(R+D+'city.bin.gz')),hl=z.readUInt32LE(4),hdr=JSON.parse(z.subarray(8,8+hl).toString()),W=z.buffer.slice(z.byteOffset+8+hl,z.byteOffset+z.length),U=new Uint16Array(W),S=new Int16Array(W),T=hdr.tile;
  const ov=openSetbacks(new Uint8Array(gunzipSync(fs.readFileSync(R+D+'setbacks.bin.gz')))),by=new Map(),dens=new Map(),bump=(m,k)=>m.set(k,(m.get(k)||0)+1),key=(t)=>t[0]+','+t[1];
  const ends=[...hdr.tiles].sort((a,b)=>a[2]-b[2]),end=new Map(ends.map((t,i)=>[key(t),i+1<ends.length?ends[i+1][2]:U.length])),low=[]; let ord=0;
  hdr.tiles.forEach((t,ti)=>{const cx=hdr.x0+(t[0]+0.5)*T,cz=hdr.z0+(t[1]+0.5)*T,g=Math.floor(t[0]/2)+','+Math.floor(t[1]/2);let o=t[2];
    for(let r=0;r<t[3];r++){const w0=U[o];if(!by.has(g))by.set(g,[]);by.get(g).push({o,ti,ord:ord+r,top:S[o+2]/4});bump(dens,Math.floor((cx+S[o+10]/hdr.q)/100)+','+Math.floor((cz+S[o+11]/hdr.q)/100));o+=10+(w0&4095)*2;for(let h=w0>>12;h>0;h--)o+=1+U[o]*2;}
    ord+=t[3];low.push({t,lowOff:o});});
  city={P:[],at:new Map(),fresh:[],n:0,answers:0};const K=new CityKern(),WY=(x,y)=>4+3*Math.sin(x/97)+2*Math.cos(y/61),LY=(x,y)=>((Math.floor(x/300)+Math.floor(y/300))%5===0?NaN:WY(x,y)+0.2),have=new Set();
  K.init({hdr,qn:'high',dens:[...dens],cut:true,farWalls:true});K.programs(facadeTable());K.place(null,true);
  const need=(i0,i1,j0,j1)=>K.records(hdr.tiles.filter((t)=>t[0]>=i0&&t[0]<=i1&&t[1]>=j0&&t[1]<=j1&&!have.has(key(t))&&have.add(key(t))).map((t)=>({key:key(t),data:U.slice(t[2],end.get(key(t)))})));
  const build=(why)=>{if(why)throw Error('city: '+why);const {ly,wp}=K.points(),on=(P,f)=>Float64Array.from({length:P.length/2},(_,q)=>f(P[q*2],P[q*2+1])),r=K.build(on(ly,LY),on(wp,WY));if(typeof r==='number')throw Error('city: '+r);};
  K.streets(null);const groups=[...by].sort((a,b)=>b[1].length-a[1].length);
  for(let g=0;g<groups.length&&g<60;g+=20){const [k,L]=groups[g],[i,j]=k.split(',').map(Number),F=[],recs=new Float64Array(L.length*5);L.sort((a,b)=>b.top-a.top);L.forEach((r,n)=>{const t=tapeOf(ov,r.ord);let at=-1;if(t){at=F.length;tapeFlat(t,F);}recs.set([r.o,r.ti,r.ord,at,r.top],n*5);});
    need(i*2-1,i*2+2,j*2-1,j*2+2);build(K.footTall({recs,tapes:Float64Array.from(F),cx:hdr.x0+(i+0.5)*2*T,cz:hdr.z0+(j+0.5)*2*T}));}
  K.streets(Float64Array.from(ov.kept.flat()),ov.S);low.sort((a,b)=>b.t[4]-a.t[4]);for(let q=0;q<low.length&&q<120;q+=24){const {t,lowOff}=low[q],x=hdr.x0+(t[0]+0.5)*T,y=hdr.z0+(t[1]+0.5)*T;need(t[0]-1,t[0]+1,t[1]-1,t[1]+1);build(K.footLow({i:t[0],j:t[1],lowOff}));}
  K.E.cityForget();write('city',Buffer.concat(city.P));console.log(`${city.answers} city jobs, ${list.length-1} ground pieces written down`);city=null; }

for(const place of ['canyon','islands','lauterbrunnen']){const z=fs.readFileSync(R+`assets/real/${place}/net.bin.gz`),b=gunzipSync(z);write('packed_'+place,Buffer.concat([u32(z.length,b.length),z,b]));}
fs.writeFileSync(out+'/list',list.join('\n')+'\n');
