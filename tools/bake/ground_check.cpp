/* What tools/bake/ground.h makes of squares, opened again and looked at: ground_check <recipes ...> (each what src/bare.js recipe() writes, in a file) */
#include "ground.h"
#include <cstdio>
#include <chrono>
#include <atomic>
int main(int n,char**v){ double tn[3]={},w[3]={},bf=0,bn=0,ms[3]={},bake=0; int c=0,bad=0,diff=0; auto now=[]{return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();};
 for(int i=1;i<n;i++){FILE*f=fopen(v[i],"rb");std::vector<u8> b(4000000);u32 m=(u32)fread(b.data(),1,b.size(),f);fclose(f);const auto&R=*(bare::Recipe*)b.data(); double t=now(); auto M=ground::made(R); bake+=now()-t; if(M.near.empty()){bad++;printf("not made %s %d %d %d\n",v[i],M.n[0],M.n[1],M.n[2]);continue;}
  c++; bf+=M.far.size(); bn+=M.near.size(); for(int s=0;s<3;s++){tn[s]+=M.n[s];w[s]=hi(w[s],M.worst[s]);}
  std::vector<u8> z=M.far; z.insert(z.end(),M.near.begin(),M.near.end()); int want[4]={M.n[0],M.n[1],M.n[1],M.n[2]}; for(int k=0;k<4;k++){ const int far=k==0||k==2,fine=k>1; areset(); t=now(); auto*h=points::open(z.data(),far||!fine?M.far.size():z.size(),R.a,R.c,far,fine); ms[k==0?0:k==3?2:1]+=(now()-t)/(k==1||k==2?2:1); if(!h||h->np!=want[k]||(!far&&h->id!=want[fine?1:0])){diff++; if(diff<4)printf("open %s case %d: %d not %d err %d\n",v[i],k,h?h->np:-1,want[k],squares::err);continue;} double A=0; auto*V=(squares::V*)((u8*)h+h->pos); auto*I=(u16*)((u8*)h+h->ix); for(int q=0;q<h->nt;q++)A+=squares::upOf(V[I[q*3]],V[I[q*3+1]],V[I[q*3+2]]); if(A!=2*1.6e9){diff++;printf("area %g\n",A);} } }
 printf("%d squares, bad %d, wrong when opened %d. points A %.0f B %.0f C %.0f; worst %.0f %.0f %.0f cm; bytes far %.0f near %.0f = %.2f a point; open ms A %.2f B %.2f C %.2f; bake %.0f ms each\n",c,bad,diff,tn[0]/c,tn[1]/c,tn[2]/c,w[0],w[1],w[2],bf/c,bn/c,(bf+bn)/tn[2],ms[0]/c,ms[1]/c,ms[2]/c,bake/c); }
