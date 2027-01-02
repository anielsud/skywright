// lowest W : the game's own ground (the stored squares' sheets, the lowest where two lie over each other) on a grid of 1.25 m over x -14 .. 26, z -16 .. 24 km: W/game.i16, rows of z, steps of 5 cm over 1,300 m; 32767: none there
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <string>
#include <algorithm>
using namespace std; typedef int i32;
static vector<i32> whole(const string& f){FILE*u=fopen(f.c_str(),"rb");if(!u){perror(f.c_str());exit(1);}fseek(u,0,SEEK_END);long n=ftell(u);rewind(u);vector<i32> v(n/4);if(fread(v.data(),4,n/4,u)!=(size_t)n/4)exit(1);fclose(u);return v;}
int main(int,char**a){string W=a[1];auto L=whole(W+"/list.bin"),d=whole(W+"/tell.bin");const int N=32000;vector<short> g((size_t)N*N,32767);size_t o=0;
 for(size_t q=0;q<L.size();q+=2)for(int k=0;k<2;k++){int n=d[o++];if(k){o+=(size_t)n*11;continue;}for(int t=0;t<n;t++,o+=11){if(d[o]==2)continue;double x[3],y[3],z[3];for(int e=0;e<3;e++){x[e]=((double)d[o+2+e*3]+L[q]*40000.+1400000)/125-.5;y[e]=d[o+3+e*3]/5.-26000;z[e]=((double)d[o+4+e*3]+L[q+1]*40000.+1600000)/125-.5;}
  double D=(x[1]-x[0])*(z[2]-z[0])-(x[2]-x[0])*(z[1]-z[0]);if(fabs(D)<1e-9)continue;int i0=max(0,(int)ceil(min({x[0],x[1],x[2]})-1e-6)),i1=min(N-1,(int)floor(max({x[0],x[1],x[2]})+1e-6)),j0=max(0,(int)ceil(min({z[0],z[1],z[2]})-1e-6)),j1=min(N-1,(int)floor(max({z[0],z[1],z[2]})+1e-6));
  for(int j=j0;j<=j1;j++)for(int i=i0;i<=i1;i++){double u=((i-x[0])*(z[2]-z[0])-(x[2]-x[0])*(j-z[0]))/D,v=((x[1]-x[0])*(j-z[0])-(i-x[0])*(z[1]-z[0]))/D;if(u<-1e-6||v<-1e-6||u+v>1+1e-6)continue;short h=(short)max(-32767.,min(32766.,round(y[0]+(y[1]-y[0])*u+(y[2]-y[0])*v)));short&G=g[(size_t)j*N+i];if(h<G)G=h;}}}
 /* a cell between a bank and its foot, where a wall stands on end, has no surface: from its neighbours, three cells wide from each side (the coarse grid is metres off there) */
 for(int r=0;r<3;r++){vector<pair<size_t,short>> f;for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){size_t k=(size_t)j*N+i;if(g[k]!=32767)continue;int s=0,c=0;for(int b=-1;b<2;b++)for(int e=-1;e<2;e++){short h=g[k+(long)b*N+e];if(h!=32767){s+=h;c++;}}if(c>1)f.push_back({k,(short)(s/c)});}for(auto&q:f)g[q.first]=q.second;printf("filled %zu\n",f.size());}
 FILE*u=fopen((W+"/game.i16").c_str(),"wb");fwrite(g.data(),2,g.size(),u);fclose(u);size_t c=0;for(short h:g)c+=h==32767;printf("none on %.0f%%\n",100.*c/g.size());}
