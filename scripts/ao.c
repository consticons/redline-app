// Ambient occlusion baker. stdin-free: ao in.bin out.bin rays
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
typedef struct{float lo[3],hi[3];int a,n;}Node; // n>0 leaf
static float*T;static int nt;static int*ix;static float*cen;static Node*nd;static int nn;
static int ax;static int cmp(const void*a,const void*b){float x=cen[*(int*)a*3+ax],y=cen[*(int*)b*3+ax];return x<y?-1:x>y;}
static int build(int s,int e){int me=nn++;Node*N=nd+me;for(int k=0;k<3;k++){N->lo[k]=1e9;N->hi[k]=-1e9;}float cl[3]={1e9,1e9,1e9},ch[3]={-1e9,-1e9,-1e9};for(int i=s;i<e;i++){float*t=T+ix[i]*9;for(int v=0;v<3;v++)for(int k=0;k<3;k++){float q=t[v*3+k];if(q<N->lo[k])N->lo[k]=q;if(q>N->hi[k])N->hi[k]=q;}for(int k=0;k<3;k++){float q=cen[ix[i]*3+k];if(q<cl[k])cl[k]=q;if(q>ch[k])ch[k]=q;}}
 if(e-s<=4){N->a=s;N->n=e-s;return me;}int a=0;for(int k=1;k<3;k++)if(ch[k]-cl[k]>ch[a]-cl[a])a=k;ax=a;qsort(ix+s,e-s,4,cmp);int m=(s+e)/2;N->n=0;build(s,m);int r=build(m,e);nd[me].a=r;return me;}
static float hit(const float*o,const float*d,float tm){float inv[3]={1/d[0],1/d[1],1/d[2]};int st[64],sp=0;st[sp++]=0;float best=tm;while(sp){Node*N=nd+st[--sp];float t0=0,t1=best;for(int k=0;k<3;k++){float a=(N->lo[k]-o[k])*inv[k],b=(N->hi[k]-o[k])*inv[k];if(a>b){float q=a;a=b;b=q;}if(a>t0)t0=a;if(b<t1)t1=b;}if(t0>t1)continue;if(N->n){for(int i=0;i<N->n;i++){float*t=T+ix[N->a+i]*9;float e1[3],e2[3],p[3],s[3],q[3];for(int k=0;k<3;k++){e1[k]=t[3+k]-t[k];e2[k]=t[6+k]-t[k];s[k]=o[k]-t[k];}
 p[0]=d[1]*e2[2]-d[2]*e2[1];p[1]=d[2]*e2[0]-d[0]*e2[2];p[2]=d[0]*e2[1]-d[1]*e2[0];float det=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2];if(fabsf(det)<1e-12f)continue;float id=1/det,u=(s[0]*p[0]+s[1]*p[1]+s[2]*p[2])*id;if(u<0||u>1)continue;q[0]=s[1]*e1[2]-s[2]*e1[1];q[1]=s[2]*e1[0]-s[0]*e1[2];q[2]=s[0]*e1[1]-s[1]*e1[0];float v=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])*id;if(v<0||u+v>1)continue;float r=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])*id;if(r>.11f&&r<best)best=r;}}else{st[sp++]=N->a;st[sp++]=(int)(N-nd)+1;}}return best;}
int main(int c,char**v){FILE*f=fopen(v[1],"rb");int h[2];fread(h,4,2,f);nt=h[0];int np=h[1];T=malloc(nt*36);fread(T,36,nt,f);float*P=malloc(np*24);fread(P,24,np,f);fclose(f);int R=atoi(v[3]);ix=malloc(nt*4);cen=malloc(nt*12);nd=malloc(sizeof(Node)*(nt*2+2));for(int i=0;i<nt;i++){ix[i]=i;for(int k=0;k<3;k++)cen[i*3+k]=(T[i*9+k]+T[i*9+3+k]+T[i*9+6+k])/3;}build(0,nt);
 uint8_t*O=malloc(np);uint32_t cap=1<<22;int*H=malloc(cap*4);memset(H,-1,cap*4);const float M=7;
 for(int i=0;i<np;i++){float*p=P+i*6;int q[6];for(int k=0;k<3;k++){q[k]=lrintf(p[k]*200);q[k+3]=lrintf(p[k+3]*20);}uint32_t hh=2166136261u;for(int k=0;k<6;k++){hh=(hh^(uint32_t)q[k])*16777619u;hh^=hh>>13;}uint32_t s=hh&(cap-1);int f=-1;while(H[s]>=0){float*z=P+H[s]*6;int ok=1;for(int k=0;k<3;k++)if(lrintf(z[k]*200)!=q[k]||lrintf(z[k+3]*20)!=q[k+3]){ok=0;break;}if(ok){f=H[s];break;}s=(s+1)&(cap-1);}if(f>=0){O[i]=O[f];continue;}H[s]=i;
  float n[3]={p[3],p[4],p[5]};float l=sqrtf(n[0]*n[0]+n[1]*n[1]+n[2]*n[2]);if(l<1e-6){O[i]=255;continue;}for(int k=0;k<3;k++)n[k]/=l;float t[3],b[3];float up[3]={0,1,0};if(fabsf(n[1])>.9f){up[0]=1;up[1]=0;}t[0]=up[1]*n[2]-up[2]*n[1];t[1]=up[2]*n[0]-up[0]*n[2];t[2]=up[0]*n[1]-up[1]*n[0];l=sqrtf(t[0]*t[0]+t[1]*t[1]+t[2]*t[2]);for(int k=0;k<3;k++)t[k]/=l;b[0]=n[1]*t[2]-n[2]*t[1];b[1]=n[2]*t[0]-n[0]*t[2];b[2]=n[0]*t[1]-n[1]*t[0];
  float sum=0;float rot=(hh&1023)/1023.f*6.2832f;for(int r=0;r<R;r++){float u=(r+.5f)/R,a=r*2.399963f+rot,sr=sqrtf(u),cz=sqrtf(1-u),x=sr*cosf(a),y=sr*sinf(a);float d[3],o[3];for(int k=0;k<3;k++){d[k]=t[k]*x+b[k]*y+n[k]*cz+1e-7f;o[k]=p[k]+n[k]*.012f;}float g=1;if(d[1]<-1e-4f&&o[1]>0.001f){float tf=-o[1]/d[1];if(tf<M)g=.35f+.65f*(tf/M);}float z=hit(o,d,M);float w=z/M;w=w<1?w*w*.0f+powf(w,.7f):1;sum+=w<g?w:g;}
  float q1=sum/R;O[i]=(uint8_t)lrintf(255*fminf(1,q1));}
 f=fopen(v[2],"wb");fwrite(O,1,np,f);fclose(f);return 0;}
