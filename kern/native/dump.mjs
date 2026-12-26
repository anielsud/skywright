// Real jobs of the stream workers' door (kern/jobs.cpp), as a browser's worker is handed them and what its build answers to each, byte for byte: linked_test.cpp's input, a file
// each and "list", their names.
//   jobs_laid   pieces of every place's ground, and the new ground's square files, each a job that stands on nothing
//   jobs_nyc    New York's: its ground told, parts of it taken out and put back between the jobs that stand on it: roads, railways, what grows, buildings
//     a file: job after job { its kind, bytes in, how many ext, how it ended, how many buffers, is it one of the city's; the ext's bytes, the buffers' }, then the job, the ext and the buffers, each at a multiple of 16
//   packed_*   packed files (kern/inflate.cpp) and what's in them
// node --import ./tools/test/node/setup.mjs kern/native/dump.mjs DIR (check.sh)
const R=process.cwd()+'/',out=process.argv[2];
const fs=await import('fs'),{gunzipSync}=await import('zlib');
const J=await import(R+'src/jobsK.js'),LK=await import(R+'src/layout/layoutK.js'),{chunksOf,jobOf}=await import(R+'tools/test/layoutkern.js'),{hiGrid}=await import(R+'tools/test/layoutcheck.js');
const list=[],write=(n,b)=>{fs.writeFileSync(out+'/'+n,b);list.push(n);},u32=(...v)=>new Uint8Array(new Uint32Array(v).buffer);
let fd=0,jobs=0,made=0;const ends=[0,0,0,0],kinds=new Set(),open=(n)=>{fd=fs.openSync(out+'/'+n,'w');list.push(n);},shut=()=>{fs.closeSync(fd);fd=0;};
const bytes=(a)=>(a?new Uint8Array(a.buffer||a,a.byteOffset||0,a.byteLength):new Uint8Array(0)),put=(a)=>{const pad=(16-(a.length%16))%16;fs.writeSync(fd,Buffer.from(a));if(pad)fs.writeSync(fd,Buffer.alloc(pad));};
{const run=J.Runner.prototype.run;J.Runner.prototype.run=function(kind,b,ext=[]){
  const i=b.slice(),x=ext.map((e)=>bytes(e).slice()),r=run.call(this,kind,b,ext);if(!fd)return r;const B=r.bufs.map(bytes);
  put(new Uint8Array(Int32Array.of(kind,i.length,x.length,r.end,B.length,kind>=J.CITY?1:0,0,0,...x.map((e)=>e.length),...B.map((e)=>e.length)).buffer));put(i);x.forEach(put);B.forEach(put);jobs++;ends[r.end]++;kinds.add(kind);if(r.end===J.DONE&&kind!==J.GROUND)made++;return r;};}

open('jobs_laid');
for(const place of ['nyc','lauterbrunnen','canyon','islands']){const {dir,ix,list:L}=chunksOf(place,6),H=hiGrid(place);for(const level of ['fine','coarse'])for(const e of L){if(level==='fine'&&e.file&&!e.pm)continue;LK.layoutK(jobOf(place,dir,ix,e,level,H));}}
const SQ=R+'assets/real/nyc/squares/',index=JSON.parse(fs.readFileSync(R+'assets/real/nyc/squares.json','utf8')),names=index.names?.length||0,file=(d,a,c)=>new Uint8Array(fs.readFileSync(`${SQ}${d}/${a}_${c}.gz`));
for(const [far,d] of ['n','f','t','p'].entries()){const L=index[d];for(let k=0;k<L.length;k+=2*Math.ceil(L.length/12)){const z=file(d,L[k],L[k+1]);J.inPlace('square')({z,a:L[k],c:L[k+1],far,sea:!index.water,names,held:far?null:J.openSquare(file('f',L[k],L[k+1]),L[k],L[k+1],1,!index.water)});}}
J.inPlace('square')({z:new Uint8Array(40),a:0,c:0,far:0,sea:0,names});shut(); // (and one that is no file)

// ---- New York, on one worker's module
const {groupsOf,pair}=await import(R+'tools/test/citykern.js'),{worldAt}=await import(R+'tools/test/node/world.mjs'),{reliefList,reliefFlat}=await import(R+'tools/test/ref/cityKern.js'),{FAR_NP}=await import(R+'src/cityBuild.js');
const {C,js}=await groupsOf(),{world:w}=await worldAt('nyc'),run=new J.Runner(),told=(o)=>{const r=run.run(J.GROUND,o.b,o.ext);if(r.end)throw Error(r.why);};open('jobs_nyc');
const U=w.roadGroup.userData,net=w.net,road=J.inPlace('road',run),flora=J.inPlace('flora',run),struct=(k)=>net.roads[k].bridge?.some(Boolean)||net.roads[k].tube?.some(Boolean);
const S=400,busy=[...U.tiles].sort((a,b)=>b.roads.length-a.roads.length),T0=busy[60],near=[];for(let k=0;k<index.n.length;k+=2)near.push([Math.hypot((index.n[k]+.5)*S-T0.x,(index.n[k+1]+.5)*S-T0.z),index.n[k],index.n[k+1]]);near.sort((p,q)=>p[0]-q[0]);
const opened=near.slice(0,9).map(([,a,c])=>{const b=J.openSquare(file('n',a,c),a,c,0,!index.water,J.openSquare(file('f',a,c),a,c,1,!index.water));return {a,c,b:b.slice(0,new Uint32Array(b.buffer,b.byteOffset,3)[2])};}),a0=Math.min(...opened.map((q)=>q.a)),c0=Math.min(...opened.map((q)=>q.c)),na=Math.max(...opened.map((q)=>q.a))-a0+1,nc=Math.max(...opened.map((q)=>q.c))-c0+1,is=new Uint8Array(na*nc);for(const q of opened)is[(q.c-c0)*na+q.a-a0]=1;
const LY=w.layout,laid=[];if(LY)for(const t of [T0,busy[61]])for(const [dx,dz] of [[0,0],[1,0],[0,1],[-1,0],[0,-1]]){const c=LY.chunkAt(Math.floor(t.x/LY.size)+dx,Math.floor(t.z/LY.size)+dz);if(c?.phys&&!laid.includes(c))laid.push(c);}
const chunks=laid.map((c)=>LY.physData(c)),oneTile=(i,j)=>{const n=17,H=new Float32Array(n*n);for(let k=0;k<n*n;k++)H[k]=20+Math.sin(k*.7)*6;const Z=2000;return {i,j,x0:i*Z,z0:j*Z,st:Z/16,segs:16,n,H};},half=w.ground.half,ti=Math.floor(half/2000)+1;
const tile=(t)=>{const r=road({type:'tile',id:1,B:U.packed(t.roads.slice(0,90),t.roads.slice(0,90).filter(struct))})[0];if(r.err)throw Error(r.err);return r;};
const {jobOf:cellJob}=await import(R+'tools/test/florajobs.js'),{woodsOf}=await import(R+'src/woodsK.js');
const {Flora}=await import(R+'src/flora.js'),q0=w.qName;w.qName='medium';const F=new Flora(w);w.qName=q0;F.setForestMask(w.flora.mask,w.flora.parks);F.keepOff(w.flora.none); /* (with grass: the World is a Low one) */
const wanted=(dense)=>{F.grove.plan(T0.x,T0.z,dense?1e9:0,F.T.far,F.T.far);return [...F.grove.cells()].filter((c)=>c.wantDense===dense).sort((a,b)=>a.d-b.d||(a.key<b.key?-1:1)).slice(0,24).map((c)=>c.k);},cells=wanted(true),cc=Array.from({length:12},(_,i)=>.05+(i*3%11)/20);
const grow=()=>{flora({type:'init',m:woodsOf(F)});for(const dense of [true,false]){const ks=wanted(dense);for(let q=0;q<ks.length;q+=8)flora(cellJob(F,ks.slice(q,q+8)));}const G=F.cover;if(G?.lawn){const ks=[...G.lawn.look(T0.x,T0.z,G.R)].slice(0,6);flora(cellJob(F,ks,ks.flatMap(()=>cc)));}};
grow();tile(T0); // (before there is a ground: what grows can't, the roads ask for every height)
if(!cells.length)throw Error('nothing grows there');
const all=J.groundIn(w.ground,chunks,2000,[oneTile(ti,0)],{index:{a0,c0,na,nc,is},blocks:opened.slice(0,6).map((q)=>q.b)});all.forEach(told);
grow();tile(T0);tile(busy[61]);{const RL=w.real?.osm?.rails||[],L=RL.filter((e)=>!e[4]&&e[2].length>=4),P=Float64Array.from(L.flatMap((e)=>Array.from(e[2]))),I=Int32Array.from(L.flatMap((e)=>[e[2].length/2,e[1]?1:0]));for(let i=-1;i<2;i++)road({type:'rail',id:1,A:[Float64Array.of(i,-1,2000),I,P]});}
// the ground changes under them, and back
for(const c of laid.slice(0,3)){told(J.chunkOut(c.ix??c.L.ix,c.iz??c.L.iz));}told(J.squareOut(opened[0].a,opened[0].c,0));tile(T0);for(const q of opened.slice(6))told(J.squareIn(q.b));for(const c of chunks.slice(0,2))told(J.chunkIn(c));told(J.tileIn(oneTile(ti,1)));told(J.tileOut(ti,0));tile(T0);grow();told(J.squareIn(opened[0].b));
// buildings: with the ground, then none
const P=pair(C,'high',[()=>()=>[{cells:[]}],()=>J.inPlace('city',run)]),far=[],rel=[],tiles=[...C.tiles.values()].filter((t)=>t.nLow>0).sort((a,b)=>b.nLow-a.nLow);await C.lines.prime(tiles.filter((_,i)=>i%24===0&&i<120));
const tall=(i)=>{const b=P.tall(js[i])[1];if(b.pk?.n)far.push(b);if(b.rd?.length)rel.push([b.M.cx,b.M.cz,b.rd]);},low=(i)=>{const r=P.low(tiles[i]);for(const c of r?.[1].cells||[])if(c.rd?.length&&rel.length<4)rel.push([c.cx,c.cz,c.rd]);};
tall(0);tall(20);for(let i=0;i<72;i+=24)low(i);
for(const [gid,r] of far.entries()){const pk=r.pk,per=new Map();for(let q=0;q<pk.n;q++){const ci=pk.prm[q*FAR_NP+1];if(!per.has(ci))per.set(ci,[]);per.get(ci).push(q);}let off=0;const L=[...per].map(([ci,recs])=>{const o={ci,recs,gid,cx:r.M.cx,cz:r.M.cz,off,size:recs.length*12};off+=o.size;return o;});for(const [k,part] of [L.slice(0,2),L.slice(2,9)].entries())if(part.length)P.H[1]({type:'far',id:1,fac:[],groups:[{gid,data:k?null:{prm:pk.prm,rings:pk.rings,pts:pk.pts,str:pk.str,edges:pk.edges,n:pk.n,I:r.A.I},base:r.M.n,drop:k===1}],jobs:part});}
for(const [x,z,F_] of rel)for(let lv=1;lv<3;lv++){const L=reliefList(F_);P.H[1]({type:'rel',id:1,jobs:[{x,z,fe:true,signs:lv<2,max:2,rd:reliefFlat(L),lvs:Uint8Array.from(L,(_,i)=>1+((i+lv)%2))}]});}
told(J.forget());shut();
for(const k of [J.CHUNK,J.SQUARE,J.TILE,J.RAIL,J.WOODS,J.CELLS,J.TUFTS,J.CITY,J.LOW,J.TALL,J.FAR,J.RELIEF,J.GROUND])if(!kinds.has(k))throw Error('no job of kind '+k);if(!ends[J.ASKS]||!ends[J.CANT]||!ends[J.BAD])throw Error('a way to end that none did: '+ends);
console.log(`${jobs} jobs written down, ${made} made, ${ends[1]} asked for heights, ${ends[2]} not possible, ${ends[3]} refused`);

for(const place of ['canyon','islands','lauterbrunnen']){const z=fs.readFileSync(R+`assets/real/${place}/net.bin.gz`),b=gunzipSync(z);write('packed_'+place,Buffer.concat([u32(z.length,b.length),z,b]));}
fs.writeFileSync(out+'/list',list.join('\n')+'\n');process.exit(0);
