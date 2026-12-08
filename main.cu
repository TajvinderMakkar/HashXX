// ============================================================
//  GPU HASHER ULTRA - 100% OFFLINE
//  MD5/SHA-1/SHA-256/SHA3 + HMAC + Perceptual Image Hashing
//  + Duplicate Finder + Integrity Monitor + Pixel Hash + Video Frame Hash
//  Build: build.bat (or nvcc -O3 -arch=sm_75 main.cu -o GpuHasher.exe -Xcompiler "/EHsc" -Xlinker /SUBSYSTEM:WINDOWS)
// ============================================================
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <commdlg.h>
#include <shlobj.h>
#include <wincodec.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#ifndef CPU_ONLY
#include <cuda_runtime.h>
#endif
#include <bcrypt.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cstdarg>
#include <cmath>
#include <string>
#include <vector>
#include <map>
#include <set>
#include <functional>
#include <fstream>
#include <algorithm>

#pragma comment(lib,"bcrypt.lib")
#pragma comment(lib,"comctl32.lib")
#pragma comment(lib,"comdlg32.lib")
#pragma comment(lib,"shell32.lib")
#pragma comment(lib,"windowscodecs.lib")
#pragma comment(lib,"ole32.lib")
#pragma comment(lib,"mfplat.lib")
#pragma comment(lib,"mfreadwrite.lib")
#pragma comment(lib,"mfuuid.lib")

#ifdef __CUDA_ARCH__
#define TABLE __constant__
#else
#define TABLE static const
#endif

// CPU-only mode defines
#ifdef CPU_ONLY
#define __host__
#define __device__
#define __global__
#define __forceinline__ inline
#define __restrict__
#endif

template<typename T> static T mx(T a,T b){ return a>b?a:b; }
template<typename T> static T mn(T a,T b){ return a<b?a:b; }

// Forward declarations
static std::wstring ToHex(const uint8_t* p,int n);
bool GpuAvailable();
bool GpuHashBatch(int n, uint8_t* buf, uint64_t bytes, const uint64_t* offs, const uint32_t* lens,
                  int algo, uint8_t* out, bool hmac, const uint8_t* key, int keyLen, uint32_t rounds);
static void CpuHashOne(const uint8_t* data, uint32_t len, int algo, uint8_t* out, uint32_t rounds, bool hmac, const std::vector<uint8_t>& key);

// ================= HASH CONSTANTS =================
TABLE uint32_t MD5_K[64] = {
0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,
0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,
0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,
0x21e1cde4,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,
0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,
0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,
0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,
0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391};

TABLE int MD5_R[64] = {
7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21};

TABLE uint32_t SHA256_K[64] = {
0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};

TABLE uint64_t KECCAK_RC[24] = {
0x0000000000000001ULL,0x0000000000008082ULL,0x800000000000808aULL,0x8000000080008000ULL,
0x000000000000808bULL,0x0000000080000001ULL,0x8000000080008081ULL,0x8000000000008009ULL,
0x000000000000008aULL,0x0000000000000088ULL,0x0000000080008009ULL,0x000000008000000aULL,
0x000000008000808bULL,0x800000000000008bULL,0x8000000000008089ULL,0x8000000000008003ULL,
0x8000000000008002ULL,0x8000000000000080ULL,0x000000000000800aULL,0x800000008000000aULL,
0x8000000080008081ULL,0x8000000000008080ULL,0x0000000080000001ULL,0x8000000080008008ULL};

TABLE int KECCAK_RHO[25] = {
0,1,62,28,27,36,44,6,55,20,3,10,43,25,39,41,45,15,21,8,18,2,61,56,14};

TABLE int DIG[4] = {16,20,32,32};

__host__ __device__ __forceinline__ uint32_t rotl32(uint32_t x,int c){return (x<<c)|(x>>(32-c));}
__host__ __device__ __forceinline__ uint32_t rotr32(uint32_t x,int c){return (x>>c)|(x<<(32-c));}
__host__ __device__ __forceinline__ uint64_t rotl64(uint64_t x,int c){return (x<<c)|(x>>(64-c));}

// ================= MD5 =================
__host__ __device__ void md5_block(uint32_t st[4], const uint8_t* p){
    uint32_t m[16];
    for(int i=0;i<16;i++) m[i]=p[i*4]|(p[i*4+1]<<8)|(p[i*4+2]<<16)|((uint32_t)p[i*4+3]<<24);
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3];
    for(int i=0;i<64;i++){
        uint32_t f; int g;
        if(i<16){f=(b&c)|(~b&d); g=i;}
        else if(i<32){f=(b&d)|(c&~d); g=(5*i+1)&15;}
        else if(i<48){f=b^c^d; g=(3*i+5)&15;}
        else {f=c^(b|~d); g=(7*i)&15;}
        uint32_t tmp=d; d=c; c=b;
        b=b+rotl32(a+f+MD5_K[i]+m[g],MD5_R[i]);
        a=tmp;
    }
    st[0]+=a; st[1]+=b; st[2]+=c; st[3]+=d;
}

__host__ __device__ void dev_md5(const uint8_t* msg, uint32_t len, uint8_t out[16]){
    uint32_t st[4]={0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476};
    uint32_t full=len>>6, rem=len-(full<<6);
    for(uint32_t i=0;i<full;i++) md5_block(st,msg+(i<<6));
    uint8_t tail[128];
    for(int i=0;i<(int)rem;i++) tail[i]=msg[(full<<6)+i];
    tail[rem]=0x80;
    int padded=(rem+1<=56)?64:128;
    for(int i=(int)rem+1;i<padded;i++) tail[i]=0;
    uint64_t bits=(uint64_t)len*8;
    for(int i=0;i<8;i++) tail[padded-8+i]=(uint8_t)(bits>>(8*i));
    md5_block(st,tail);
    if(padded==128) md5_block(st,tail+64);
    for(int j=0;j<4;j++) for(int k=0;k<4;k++) out[j*4+k]=(uint8_t)(st[j]>>(8*k));
}

// ================= SHA-1 =================
__host__ __device__ void sha1_block(uint32_t st[5], const uint8_t* p){
    uint32_t w[80];
    for(int i=0;i<16;i++)
        w[i]=((uint32_t)p[i*4]<<24)|((uint32_t)p[i*4+1]<<16)|((uint32_t)p[i*4+2]<<8)|p[i*4+3];
    for(int i=16;i<80;i++){ uint32_t x=w[i-3]^w[i-8]^w[i-14]^w[i-16]; w[i]=rotl32(x,1); }
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3],e=st[4];
    for(int i=0;i<80;i++){
        uint32_t f,k;
        if(i<20){f=(b&c)|(~b&d); k=0x5A827999;}
        else if(i<40){f=b^c^d; k=0x6ED9EBA1;}
        else if(i<60){f=(b&c)|(b&d)|(c&d); k=0x8F1BBCDC;}
        else {f=b^c^d; k=0xCA62C1D6;}
        uint32_t t=rotl32(a,5)+f+e+k+w[i];
        e=d; d=c; c=rotl32(b,30); b=a; a=t;
    }
    st[0]+=a;st[1]+=b;st[2]+=c;st[3]+=d;st[4]+=e;
}

__host__ __device__ void dev_sha1(const uint8_t* msg, uint32_t len, uint8_t out[20]){
    uint32_t st[5]={0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476,0xC3D2E1F0};
    uint32_t full=len>>6, rem=len-(full<<6);
    for(uint32_t i=0;i<full;i++) sha1_block(st,msg+(i<<6));
    uint8_t tail[128];
    for(int i=0;i<(int)rem;i++) tail[i]=msg[(full<<6)+i];
    tail[rem]=0x80;
    int padded=(rem+1<=56)?64:128;
    for(int i=(int)rem+1;i<padded;i++) tail[i]=0;
    uint64_t bits=(uint64_t)len*8;
    for(int i=0;i<8;i++) tail[padded-1-i]=(uint8_t)(bits>>(8*i));
    sha1_block(st,tail);
    if(padded==128) sha1_block(st,tail+64);
    for(int j=0;j<5;j++) for(int k=0;k<4;k++) out[j*4+k]=(uint8_t)(st[j]>>(24-8*k));
}

// ================= SHA-256 =================
__host__ __device__ void sha256_block(uint32_t st[8], const uint8_t* p){
    uint32_t w[64];
    for(int i=0;i<16;i++)
        w[i]=((uint32_t)p[i*4]<<24)|((uint32_t)p[i*4+1]<<16)|((uint32_t)p[i*4+2]<<8)|p[i*4+3];
    for(int i=16;i<64;i++){
        uint32_t s0=rotr32(w[i-15],7)^rotr32(w[i-15],18)^(w[i-15]>>3);
        uint32_t s1=rotr32(w[i-2],17)^rotr32(w[i-2],19)^(w[i-2]>>10);
        w[i]=w[i-16]+s0+w[i-7]+s1;
    }
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3],e=st[4],f=st[5],g=st[6],h=st[7];
    for(int i=0;i<64;i++){
        uint32_t S1=rotr32(e,6)^rotr32(e,11)^rotr32(e,25);
        uint32_t ch=(e&f)^(~e&g);
        uint32_t t1=h+S1+ch+SHA256_K[i]+w[i];
        uint32_t S0=rotr32(a,2)^rotr32(a,13)^rotr32(a,22);
        uint32_t maj=(a&b)^(a&c)^(b&c);
        uint32_t t2=S0+maj;
        h=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
    }
    st[0]+=a;st[1]+=b;st[2]+=c;st[3]+=d;st[4]+=e;st[5]+=f;st[6]+=g;st[7]+=h;
}

__host__ __device__ void dev_sha256(const uint8_t* msg, uint32_t len, uint8_t out[32]){
    uint32_t st[8]={0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
                    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
    uint32_t full=len>>6, rem=len-(full<<6);
    for(uint32_t i=0;i<full;i++) sha256_block(st,msg+(i<<6));
    uint8_t tail[128];
    for(int i=0;i<(int)rem;i++) tail[i]=msg[(full<<6)+i];
    tail[rem]=0x80;
    int padded=(rem+1<=56)?64:128;
    for(int i=(int)rem+1;i<padded;i++) tail[i]=0;
    uint64_t bits=(uint64_t)len*8;
    for(int i=0;i<8;i++) tail[padded-1-i]=(uint8_t)(bits>>(8*i));
    sha256_block(st,tail);
    if(padded==128) sha256_block(st,tail+64);
    for(int j=0;j<8;j++) for(int k=0;k<4;k++) out[j*4+k]=(uint8_t)(st[j]>>(24-8*k));
}

// ================= SHA3-256 (Keccak) =================
__host__ __device__ void keccak_f(uint64_t st[25]){
    for(int rnd=0;rnd<24;rnd++){
        uint64_t C[5],B[25];
        for(int x=0;x<5;x++) C[x]=st[x]^st[x+5]^st[x+10]^st[x+15]^st[x+20];
        for(int x=0;x<5;x++){
            uint64_t d=C[(x+4)%5]^rotl64(C[(x+1)%5],1);
            for(int y=0;y<25;y+=5) st[x+y]^=d;
        }
        for(int x=0;x<5;x++)for(int y=0;y<5;y++){
            int idx=x+5*y;
            B[y+5*((2*x+3*y)%5)]=rotl64(st[idx],KECCAK_RHO[idx]);
        }
        for(int x=0;x<5;x++)for(int y=0;y<5;y++)
            st[x+5*y]=B[x+5*y]^((~B[(x+1)%5+5*y])&B[(x+2)%5+5*y]);
        st[0]^=KECCAK_RC[rnd];
    }
}

__host__ __device__ void dev_sha3(const uint8_t* msg, uint32_t len, uint8_t out[32]){
    uint64_t st[25];
    for(int i=0;i<25;i++) st[i]=0;
    const int RATE=136;
    uint32_t full=len/RATE, rem=len-(full*RATE);
    for(uint32_t b=0;b<full;b++){
        const uint8_t* p=msg+b*RATE;
        for(int j=0;j<17;j++){
            uint64_t v=0; for(int k=7;k>=0;k--) v=(v<<8)|p[j*8+k];
            st[j]^=v;
        }
        keccak_f(st);
    }
    uint8_t tail[136];
    for(int i=0;i<RATE;i++) tail[i]=0;
    for(int i=0;i<(int)rem;i++) tail[i]=msg[full*RATE+i];
    tail[rem]=0x06; tail[RATE-1]|=0x80;
    for(int j=0;j<17;j++){
        uint64_t v=0; for(int k=7;k>=0;k--) v=(v<<8)|tail[j*8+k];
        st[j]^=v;
    }
    keccak_f(st);
    for(int j=0;j<4;j++) for(int k=0;k<8;k++) out[j*8+k]=(uint8_t)(st[j]>>(8*k));
}

// ================= UNIFIED HASH WITH ROUNDS =================
__host__ __device__ void dev_hash(int algo, const uint8_t* m, uint32_t len, uint8_t* out, uint32_t rounds){
    if(rounds<1) rounds=1;
    if(algo==0){
        uint8_t d[16],t[16];
        dev_md5(m,len,d);
        for(uint32_t r=1;r<rounds;r++){ for(int i=0;i<16;i++) t[i]=d[i]; dev_md5(t,16,d); }
        for(int i=0;i<16;i++) out[i]=d[i];
    } else if(algo==1){
        uint8_t d[20],t[20];
        dev_sha1(m,len,d);
        for(uint32_t r=1;r<rounds;r++){ for(int i=0;i<20;i++) t[i]=d[i]; dev_sha1(t,20,d); }
        for(int i=0;i<20;i++) out[i]=d[i];
    } else if(algo==2){
        uint8_t d[32],t[32];
        dev_sha256(m,len,d);
        for(uint32_t r=1;r<rounds;r++){ for(int i=0;i<32;i++) t[i]=d[i]; dev_sha256(t,32,d); }
        for(int i=0;i<32;i++) out[i]=d[i];
    } else {
        uint8_t d[32],t[32];
        dev_sha3(m,len,d);
        for(uint32_t r=1;r<rounds;r++){ for(int i=0;i<32;i++) t[i]=d[i]; dev_sha3(t,32,d); }
        for(int i=0;i<32;i++) out[i]=d[i];
    }
}


// ================= CUDA KERNELS =================
__global__ void hashKernel(const uint8_t* __restrict__ buf, const uint64_t* __restrict__ offs,
                          const uint32_t* __restrict__ lens, int n, int algo, uint32_t rounds,
                          uint8_t* __restrict__ out)
{
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n) return;
    dev_hash(algo, buf+offs[i], lens[i], out+(size_t)i*32, rounds);
}

__global__ void hmacKernel(const uint8_t* __restrict__ buf, const uint64_t* __restrict__ offs,
                          const uint32_t* __restrict__ lens, const uint8_t* __restrict__ key,
                          int keyLen, int block, int n, int algo, uint8_t* __restrict__ out)
{
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n) return;
    uint8_t kx[136],ko[136],tmp[136+512],t2[168],idig[32];
    for(int j=0;j<block;j++){
        uint8_t k=(j<keyLen)?key[j]:0;
        kx[j]=k^0x36; ko[j]=k^0x5c;
    }
    uint32_t len=lens[i];
    if(len>512) len=512;
    for(int j=0;j<block;j++) tmp[j]=kx[j];
    for(uint32_t j=0;j<len;j++) tmp[block+j]=buf[offs[i]+j];
    dev_hash(algo,tmp,block+len,idig,1);
    for(int j=0;j<block;j++) t2[j]=ko[j];
    for(int j=0;j<DIG[algo];j++) t2[block+j]=idig[j];
    dev_hash(algo,t2,block+DIG[algo],out+(size_t)i*32,1);
}

// ================= PERCEPTUAL IMAGE HASH (GPU) =================
__host__ __device__ uint64_t phash_one(const float* A, const float* CB){
    float T[1024],D[1024];
    for(int u=0;u<32;u++)for(int y=0;y<32;y++){
        float s=0;
        for(int x=0;x<32;x++) s+=CB[u*32+x]*A[x*32+y];
        T[u*32+y]=s;
    }
    for(int v=0;v<32;v++)for(int x=0;x<32;x++){
        float s=0;
        for(int y=0;y<32;y++) s+=CB[v*32+y]*T[x*32+y];
        D[v*32+x]=s;
    }
    float vals[63]; int k=0;
    for(int v=0;v<8;v++)for(int u=0;u<8;u++){
        if(v==0&&u==0) continue;
        vals[k++]=D[v*32+u];
    }
    for(int a=1;a<63;a++){ float t=vals[a]; int b=a-1; while(b>=0&&vals[b]>t){vals[b+1]=vals[b];b--;} vals[b+1]=t; }
    float med=vals[31];
    uint64_t h=0; int bit=0;
    for(int v=0;v<8;v++)for(int u=0;u<8;u++){
        if(v==0&&u==0) continue;
        if(D[v*32+u]>med) h|=(1ULL<<bit);
        bit++;
    }
    return h;
}

__global__ void phashKernel(const float* __restrict__ imgs, const float* __restrict__ CB,
                            int n, uint64_t* __restrict__ out)
{
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n) return;
    out[i]=phash_one(imgs+(size_t)i*1024, CB);
}

__global__ void pairKernel(const uint64_t* __restrict__ h, long long npairs, int n, int thresh,
                           int* cnt, int* mi, int* mj, int maxOut)
{
    long long p=blockIdx.x*(long long)blockDim.x+threadIdx.x;
    if(p>=npairs) return;
    double nn=(double)n;
    int i=(int)((2.0*nn-1.0-sqrt((2.0*nn-1.0)*(2.0*nn-1.0)-8.0*(double)p))*0.5);
    while(i>0 && (long long)i*(2*n-1-i)/2 > p) i--;
    while((long long)(i+1)*(2*n-2-i)/2 <= p) i++;
    int j=i+1+(int)(p-(long long)i*(2*n-1-i)/2);
    int d=__popc(h[i]^h[j]);
    if(d<=thresh){
        int idx=atomicAdd(cnt,1);
        if(idx<maxOut){ mi[idx]=i; mj[idx]=j; }
    }
}

__global__ void refKernel(const uint64_t* __restrict__ h, int n, uint64_t ref, int* dist)
{
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i<n) dist[i]=__popc(h[i]^ref);
}

// ================= GPU LAUNCHER FUNCTIONS =================
static char g_cudaErr[256]="";
#define CUDACK(x) do{ cudaError_t e_=(x); if(e_!=cudaSuccess){ \
    snprintf(g_cudaErr,256,"CUDA: %s",cudaGetErrorString(e_)); return false; } }while(0)

bool GpuHashBatch(int n, uint8_t* buf, uint64_t bytes, const uint64_t* offs, const uint32_t* lens,
                  int algo, uint8_t* out, bool hmac, const uint8_t* key, int keyLen, uint32_t rounds)
{
    if(n<=0) return true;
    int ndev=0;
    if(cudaGetDeviceCount(&ndev)!=cudaSuccess || ndev<=0){ snprintf(g_cudaErr,256,"No CUDA device"); return false; }
    int block=(algo==3)?136:64;
    for(int d=0; d<ndev; d++){
        int s=(int)((long long)n*d/ndev), e=(int)((long long)n*(d+1)/ndev);
        int cnt=e-s; if(cnt<=0) continue;
        CUDACK(cudaSetDevice(d));
        uint64_t base=offs[s], by=offs[e]-base;
        std::vector<uint64_t> lofs(cnt+1);
        for(int i=0;i<=cnt;i++) lofs[i]=offs[s+i]-base;
        uint8_t *d_buf=nullptr,*d_key=nullptr,*d_out=nullptr;
        uint64_t* d_offs=nullptr; uint32_t* d_lens=nullptr;
        CUDACK(cudaMalloc(&d_buf, by?by:1));
        CUDACK(cudaMalloc(&d_offs,(size_t)(cnt+1)*8));
        CUDACK(cudaMalloc(&d_lens,(size_t)cnt*4));
        CUDACK(cudaMalloc(&d_out,(size_t)cnt*32));
        if(hmac){ CUDACK(cudaMalloc(&d_key,(size_t)block)); CUDACK(cudaMemcpy(d_key,key,block,cudaMemcpyHostToDevice)); }
        if(by) CUDACK(cudaMemcpy(d_buf,buf+base,by,cudaMemcpyHostToDevice));
        CUDACK(cudaMemcpy(d_offs,lofs.data(),(size_t)(cnt+1)*8,cudaMemcpyHostToDevice));
        CUDACK(cudaMemcpy(d_lens,lens+s,(size_t)cnt*4,cudaMemcpyHostToDevice));
        int threads=256;
        int blocks_gpu=(cnt+threads-1)/threads;
        if(hmac) hmacKernel<<<blocks_gpu,threads>>>(d_buf,d_offs,d_lens,d_key,keyLen,block,cnt,algo,d_out);
        else     hashKernel<<<blocks_gpu,threads>>>(d_buf,d_offs,d_lens,cnt,algo,rounds,d_out);
        cudaError_t kerr=cudaGetLastError();
        if(kerr!=cudaSuccess){ snprintf(g_cudaErr,256,"Kernel: %s",cudaGetErrorString(kerr)); return false; }
        CUDACK(cudaMemcpy(out+(size_t)s*32,d_out,(size_t)cnt*32,cudaMemcpyDeviceToHost));
        cudaFree(d_buf); cudaFree(d_offs); cudaFree(d_lens); cudaFree(d_out);
        if(d_key) cudaFree(d_key);
    }
    return true;
}

bool GpuPHashBatch(int n, const float* imgs, uint64_t* out){
    if(n<=0) return true;
    std::vector<float> cb(1024);
    for(int u=0;u<32;u++)for(int x=0;x<32;x++)
        cb[u*32+x]=(float)((u==0?sqrt(1.0/32.0):sqrt(2.0/32.0))*cos((2*x+1)*u*3.14159265358979323846/64.0));
    float *d_cb=nullptr,*d_imgs=nullptr; uint64_t* d_out=nullptr;
    CUDACK(cudaMalloc(&d_cb,1024*4));
    CUDACK(cudaMemcpy(d_cb,cb.data(),1024*4,cudaMemcpyHostToDevice));
    CUDACK(cudaMalloc(&d_imgs,(size_t)n*1024*4));
    CUDACK(cudaMalloc(&d_out,(size_t)n*8));
    CUDACK(cudaMemcpy(d_imgs,imgs,(size_t)n*1024*4,cudaMemcpyHostToDevice));
    int blocks=(n+255)/256;
    phashKernel<<<blocks,256>>>(d_imgs,d_cb,n,d_out);
    cudaError_t kerr=cudaGetLastError();
    if(kerr!=cudaSuccess){ snprintf(g_cudaErr,256,"pHash: %s",cudaGetErrorString(kerr)); return false; }
    CUDACK(cudaMemcpy(out,d_out,(size_t)n*8,cudaMemcpyDeviceToHost));
    cudaFree(d_cb); cudaFree(d_imgs); cudaFree(d_out);
    return true;
}

bool GpuFindPairs(const uint64_t* h, int n, int thresh,
                  std::vector<std::pair<std::pair<int,int>,int>>& matches)
{
    long long npairs=(long long)n*(n-1)/2;
    if(npairs<=0) return true;
    const int MAXOUT=100000;
    uint64_t* d_h=nullptr; int *d_cnt=nullptr,*d_mi=nullptr,*d_mj=nullptr;
    CUDACK(cudaMalloc(&d_h,(size_t)n*8));
    CUDACK(cudaMemcpy(d_h,h,(size_t)n*8,cudaMemcpyHostToDevice));
    CUDACK(cudaMalloc(&d_cnt,4));
    CUDACK(cudaMalloc(&d_mi,(size_t)MAXOUT*4));
    CUDACK(cudaMalloc(&d_mj,(size_t)MAXOUT*4));
    CUDACK(cudaMemset(d_cnt,0,4));
    int blocks=(int)mx(1LL,(npairs+255)/256);
    pairKernel<<<blocks,256>>>(d_h,npairs,n,thresh,d_cnt,d_mi,d_mj,MAXOUT);
    cudaError_t kerr=cudaGetLastError();
    if(kerr!=cudaSuccess){ snprintf(g_cudaErr,256,"pair: %s",cudaGetErrorString(kerr)); return false; }
    int cnt=0;
    CUDACK(cudaMemcpy(&cnt,d_cnt,4,cudaMemcpyDeviceToHost));
    int got=cnt<MAXOUT?cnt:MAXOUT;
    std::vector<int> mi(got?got:1),mj(got?got:1);
    if(got){
        CUDACK(cudaMemcpy(mi.data(),d_mi,(size_t)got*4,cudaMemcpyDeviceToHost));
        CUDACK(cudaMemcpy(mj.data(),d_mj,(size_t)got*4,cudaMemcpyDeviceToHost));
    }
    cudaFree(d_h); cudaFree(d_cnt); cudaFree(d_mi); cudaFree(d_mj);
    auto pc=[](uint64_t x){int c=0;while(x){x&=x-1;c++;}return c;};
    for(int i=0;i<got;i++)
        matches.push_back({{mi[i],mj[i]},pc(h[mi[i]]^h[mj[i]])});
    return true;
}

bool GpuRefDist(const uint64_t* h, int n, uint64_t ref, int* dist){
    uint64_t* d_h=nullptr; int* d_d=nullptr;
    CUDACK(cudaMalloc(&d_h,(size_t)n*8));
    CUDACK(cudaMalloc(&d_d,(size_t)n*4));
    CUDACK(cudaMemcpy(d_h,h,(size_t)n*8,cudaMemcpyHostToDevice));
    refKernel<<<(n+255)/256,256>>>(d_h,n,ref,d_d);
    cudaError_t kerr=cudaGetLastError();
    if(kerr!=cudaSuccess){ snprintf(g_cudaErr,256,"ref: %s",cudaGetErrorString(kerr)); return false; }
    CUDACK(cudaMemcpy(dist,d_d,(size_t)n*4,cudaMemcpyDeviceToHost));
    cudaFree(d_h); cudaFree(d_d);
    return true;
}

std::wstring GpuInfoString(){
    int ndev=0; cudaGetDeviceCount(&ndev);
    if(ndev<=0) return L"No NVIDIA GPU detected (CPU mode)  |  100% OFFLINE";
    std::wstring s;
    for(int d=0; d<ndev && d<3; d++){
        cudaDeviceProp p;
        if(cudaGetDeviceProperties(&p,d)!=cudaSuccess) continue;
        wchar_t b[256];
        swprintf(b,256,L"%sGPU%d: %hs [%d SMs, %d MB]", d?L"  |  ":L"", d, p.name,
                 p.multiProcessorCount, (int)(p.totalGlobalMem>>20));
        s+=b;
    }
    return s+L"  |  100% OFFLINE";
}

// ================= CPU FALLBACK PATHS (Windows CNG) =================
static BCRYPT_ALG_HANDLE GetCngAlg(int algo){
    static BCRYPT_ALG_HANDLE a[3]={nullptr,nullptr,nullptr};
    if(!a[algo]){
        LPCWSTR id=algo==0?L"MD5":algo==1?L"SHA1":L"SHA256";
        BCryptOpenAlgorithmProvider(&a[algo],id,nullptr,0);
    }
    return a[algo];
}

bool CpuHashFile(const wchar_t* path,int algo,uint8_t* out){
    FILE* f=_wfopen(path,L"rb"); if(!f) return false;
    BCRYPT_HASH_HANDLE h=nullptr;
    if(FAILED(BCryptCreateHash(GetCngAlg(algo),&h,nullptr,0,nullptr,0,0))){ fclose(f); return false; }
    static uint8_t chunk[1<<20]; size_t r; bool ok=true;
    while((r=fread(chunk,1,sizeof(chunk),f))>0)
        if(FAILED(BCryptHashData(h,chunk,(ULONG)r,0))){ ok=false; break; }
    if(ok) ok=SUCCEEDED(BCryptFinishHash(h,out,DIG[algo],0));
    BCryptDestroyHash(h); fclose(f); return ok;
}

void CpuHashOne(const uint8_t* m,uint32_t len,int algo,uint8_t* out,uint32_t rounds,
                bool hmac,const std::vector<uint8_t>& key)
{
    if(hmac && len<=512){
        int block=(algo==3)?136:64;
        uint8_t kx[136],ko[136],tmp[136+512],t2[168],idig[32];
        for(int j=0;j<block;j++){
            uint8_t k=(j<(int)key.size())?key[j]:0;
            kx[j]=k^0x36; ko[j]=k^0x5c;
        }
        for(int j=0;j<block;j++) tmp[j]=kx[j];
        for(uint32_t j=0;j<len;j++) tmp[block+j]=m[j];
        dev_hash(algo,tmp,block+len,idig,1);
        for(int j=0;j<block;j++) t2[j]=ko[j];
        for(int j=0;j<DIG[algo];j++) t2[block+j]=idig[j];
        dev_hash(algo,t2,block+DIG[algo],out,1);
    } else dev_hash(algo,m,len,out,rounds);
}

bool CpuBench(int algo,int msgs,uint8_t* data,double* rate){
    std::vector<uint8_t> dig(32);
    LARGE_INTEGER t0,t1,f; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&t0);
    if(algo<=2){
        for(int i=0;i<msgs;i++){
            BCRYPT_HASH_HANDLE h=nullptr;
            if(FAILED(BCryptCreateHash(GetCngAlg(algo),&h,nullptr,0,nullptr,0,0))) return false;
            BCryptHashData(h,data+(size_t)i*64,64,0);
            BCryptFinishHash(h,dig.data(),DIG[algo],0);
            BCryptDestroyHash(h);
        }
    } else for(int i=0;i<msgs;i++) dev_hash(3,data+(size_t)i*64,64,dig.data(),1);
    QueryPerformanceCounter(&t1);
    *rate=(double)msgs/((double)(t1.QuadPart-t0.QuadPart)/f.QuadPart);
    return true;
}

bool GpuBench(int algo,int msgs,uint8_t* data,double* rate){
    std::vector<uint64_t> offs(msgs+1);
    std::vector<uint32_t> lens(msgs,64);
    for(int i=0;i<=msgs;i++) offs[i]=(uint64_t)i*64;
    std::vector<uint8_t> out((size_t)msgs*32);
    if(!GpuHashBatch(64,data,(uint64_t)msgs*64,offs.data(),lens.data(),algo,out.data(),false,nullptr,0,1)) return false;
    LARGE_INTEGER t0,t1,f; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&t0);
    if(!GpuHashBatch(msgs,data,(uint64_t)msgs*64,offs.data(),lens.data(),algo,out.data(),false,nullptr,0,1)) return false;
    QueryPerformanceCounter(&t1);
    *rate=(double)msgs/((double)(t1.QuadPart-t0.QuadPart)/f.QuadPart);
    return true;
}

// ================= IMAGE DECODE (Windows WIC - 100% offline) =================
static IWICImagingFactory* g_wic=nullptr;

static bool InitWic(){
    if(g_wic) return true;
    return SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory,nullptr,CLSCTX_INPROC_SERVER,
                      IID_IWICImagingFactory,(void**)&g_wic));
}

static bool DecodeGray(const wchar_t* path,std::vector<uint8_t>& gray,int& w,int& h){
    if(!InitWic()) return false;
    IWICBitmapDecoder* dec=nullptr;
    if(FAILED(g_wic->CreateDecoderFromFilename(path,nullptr,GENERIC_READ,
               WICDecodeMetadataCacheOnDemand,&dec))) return false;
    IWICBitmapFrameDecode* frame=nullptr;
    if(FAILED(dec->GetFrame(0,&frame))){ dec->Release(); return false; }
    UINT iw=0,ih=0; frame->GetSize(&iw,&ih);
    IWICBitmapSource* src=frame;
    IWICBitmapScaler* sc=nullptr;
    if(iw>256||ih>256){
        if(SUCCEEDED(g_wic->CreateBitmapScaler(&sc))){
            double s=256.0/(double)mx(iw,ih);
            UINT nw=mx(1u,(UINT)(iw*s)),nh=mx(1u,(UINT)(ih*s));
            if(SUCCEEDED(sc->Initialize(frame,nw,nh,WICBitmapInterpolationModeFant))){
                src=sc; iw=nw; ih=nh;
            }
        }
    }
    bool ok=false;
    IWICFormatConverter* conv=nullptr;
    if(SUCCEEDED(g_wic->CreateFormatConverter(&conv)) &&
       SUCCEEDED(conv->Initialize(src,GUID_WICPixelFormat8bppGray,WICBitmapDitherTypeNone,
                                  nullptr,0,WICBitmapPaletteTypeMedianCut))){
        gray.resize((size_t)iw*ih);
        ok=SUCCEEDED(conv->CopyPixels(nullptr,iw,(UINT)gray.size(),gray.data()));
        conv->Release();
    }
    if(sc) sc->Release();
    frame->Release(); dec->Release();
    w=(int)iw; h=(int)ih;
    return ok;
}

static void ResizeGray(const std::vector<uint8_t>& g,int w,int h,int tw,int th,std::vector<uint8_t>& out){
    out.assign((size_t)tw*th,0);
    for(int y=0;y<th;y++)for(int x=0;x<tw;x++){
        int x0=x*w/tw, x1=mx((x+1)*w/tw,x0+1);
        int y0=y*h/th, y1=mx((y+1)*h/th,y0+1);
        uint32_t s=0,c=0;
        for(int yy=y0;yy<y1&&yy<h;yy++)for(int xx=x0;xx<x1&&xx<w;xx++){ s+=g[yy*w+xx]; c++; }
        out[(size_t)y*tw+x]=c?(uint8_t)(s/c):0;
    }
}

static uint64_t AHashOf(const std::vector<uint8_t>& p){
    uint32_t s=0; for(auto v:p) s+=v;
    uint32_t mean=s/(uint32_t)p.size();
    uint64_t h=0; int b=0;
    for(auto v:p){ if(v>mean) h|=(1ULL<<b); b++; }
    return h;
}

static uint64_t DHashOf(const std::vector<uint8_t>& p){
    uint64_t h=0; int b=0;
    for(int y=0;y<8;y++)for(int x=0;x<8;x++){
        if(p[y*9+x]<p[y*9+x+1]) h|=(1ULL<<b);
        b++;
    }
    return h;
}

static bool IsImageExt(const std::wstring& f){
    const wchar_t* exts[]={L".png",L".jpg",L".jpeg",L".bmp",L".gif",L".tif",L".tiff",L".webp",L".ico",L".wmf"};
    for(auto e:exts){
        size_t n=wcslen(e);
        if(f.size()>=n && _wcsicmp(f.c_str()+f.size()-n,e)==0) return true;
    }
    return false;
}

static int pop64(uint64_t x){int c=0;while(x){x&=x-1;c++;}return c;}

// ================= PIXEL HASH & VIDEO DETECTION =================
static bool IsVideoExt(const std::wstring& f){
    const wchar_t* exts[]={L".mp4",L".avi",L".mov",L".wmv",L".mkv",L".flv",L".webm",L".m4v",L".mpg",L".mpeg"};
    for(auto e:exts){
        size_t n=wcslen(e);
        if(f.size()>=n && _wcsicmp(f.c_str()+f.size()-n,e)==0) return true;
    }
    return false;
}

// Decode RGB pixels for pixel hash (returns RGBA)
static bool DecodeRGBA(const wchar_t* path,std::vector<uint8_t>& rgba,int& w,int& h){
    if(!InitWic()) return false;
    IWICBitmapDecoder* dec=nullptr;
    if(FAILED(g_wic->CreateDecoderFromFilename(path,nullptr,GENERIC_READ,
               WICDecodeMetadataCacheOnDemand,&dec))) return false;
    IWICBitmapFrameDecode* frame=nullptr;
    if(FAILED(dec->GetFrame(0,&frame))){ dec->Release(); return false; }
    UINT iw=0,ih=0; frame->GetSize(&iw,&ih);
    
    bool ok=false;
    IWICFormatConverter* conv=nullptr;
    if(SUCCEEDED(g_wic->CreateFormatConverter(&conv)) &&
       SUCCEEDED(conv->Initialize(frame,GUID_WICPixelFormat32bppRGBA,WICBitmapDitherTypeNone,
                                  nullptr,0,WICBitmapPaletteTypeMedianCut))){
        rgba.resize((size_t)iw*ih*4);
        ok=SUCCEEDED(conv->CopyPixels(nullptr,iw*4,(UINT)rgba.size(),rgba.data()));
        conv->Release();
    }
    frame->Release(); dec->Release();
    w=(int)iw; h=(int)ih;
    return ok;
}

// Generate pixel hash using SHA-256 of all pixel data
static std::wstring PixelHashOf(const wchar_t* path,int algo=2){
    std::vector<uint8_t> rgba;
    int w,h;
    if(!DecodeRGBA(path,rgba,w,h)) return L"ERROR";
    
    std::vector<uint8_t> out(32);
    // Use GPU if available, otherwise CPU
    uint8_t* d_data=nullptr;
    if(cudaMalloc(&d_data,rgba.size())==cudaSuccess){
        cudaMemcpy(d_data,rgba.data(),rgba.size(),cudaMemcpyHostToDevice);
        std::vector<uint64_t> offs={0,rgba.size()};
        std::vector<uint32_t> lens={(uint32_t)rgba.size()};
        if(GpuHashBatch(1,d_data,rgba.size(),offs.data(),lens.data(),algo,out.data(),false,nullptr,0,1)){
            cudaFree(d_data);
            return ToHex(out.data(),32);
        }
        cudaFree(d_data);
    }
    // CPU fallback
    CpuHashOne(rgba.data(),(uint32_t)rgba.size(),algo,out.data(),1,false,{});
    return ToHex(out.data(),32);
}

// ================= VIDEO FRAME EXTRACTION (Windows Media Foundation) =================
static bool g_mfInitialized = false;

static bool InitMF(){
    if(g_mfInitialized) return true;
    if(SUCCEEDED(MFStartup(MF_VERSION))){
        g_mfInitialized = true;
        return true;
    }
    return false;
}

// Extract single frame from video at given timestamp
static bool ExtractVideoFrame(const wchar_t* path, LONGLONG timestamp, std::vector<uint8_t>& rgba, int& w, int& h){
    if(!InitMF()) return false;
    
    IMFSourceReader* reader = nullptr;
    if(FAILED(MFCreateSourceReaderFromURL(path, nullptr, &reader))) return false;
    
    // Configure to get RGB32 output
    IMFMediaType* mediaType = nullptr;
    MFCreateMediaType(&mediaType);
    mediaType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    mediaType->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
    reader->SetCurrentMediaType(MF_SOURCE_READER_FIRST_VIDEO_STREAM, nullptr, mediaType);
    mediaType->Release();
    
    // Seek to timestamp
    PROPVARIANT var;
    PropVariantInit(&var);
    var.vt = VT_I8;
    var.hVal.QuadPart = timestamp;
    reader->SetCurrentPosition(GUID_NULL, var);
    PropVariantClear(&var);
    
    // Read frame
    IMFSample* sample = nullptr;
    DWORD flags = 0;
    if(FAILED(reader->ReadSample(MF_SOURCE_READER_FIRST_VIDEO_STREAM, 0, nullptr, &flags, nullptr, &sample))){
        reader->Release();
        return false;
    }
    
    if(!sample || (flags & MF_SOURCE_READERF_ERROR)){
        if(sample) sample->Release();
        reader->Release();
        return false;
    }
    
    IMFMediaBuffer* buffer = nullptr;
    sample->ConvertToContiguousBuffer(&buffer);
    
    BYTE* data = nullptr;
    DWORD length = 0;
    buffer->Lock(&data, nullptr, &length);
    
    // Get dimensions
    IMFMediaType* currentType = nullptr;
    reader->GetCurrentMediaType(MF_SOURCE_READER_FIRST_VIDEO_STREAM, &currentType);
    UINT32 width = 0, height = 0;
    MFGetAttributeSize(currentType, MF_MT_FRAME_SIZE, &width, &height);
    currentType->Release();
    
    w = (int)width;
    h = (int)height;
    rgba.assign(data, data + length);
    
    buffer->Unlock();
    buffer->Release();
    sample->Release();
    reader->Release();
    
    return true;
}

// Extract N frames evenly distributed across video and generate hashes
static bool VideoFrameHashes(const wchar_t* path, int numFrames, std::vector<std::wstring>& frameHashes, std::wstring& combinedHash, int algo=2){
    if(!InitMF()) return false;
    
    IMFSourceReader* reader = nullptr;
    if(FAILED(MFCreateSourceReaderFromURL(path, nullptr, &reader))) return false;
    
    // Get video duration
    PROPVARIANT var;
    PropVariantInit(&var);
    if(FAILED(reader->GetPresentationAttribute(MF_SOURCE_READER_MEDIASOURCE, MF_PD_DURATION, &var))){
        reader->Release();
        return false;
    }
    LONGLONG duration = var.hVal.QuadPart;
    PropVariantClear(&var);
    reader->Release();
    
    // Extract frames at intervals
    frameHashes.clear();
    std::vector<uint8_t> allFrameData;
    
    for(int i = 0; i < numFrames; i++){
        LONGLONG timestamp = (duration * i) / numFrames;
        std::vector<uint8_t> rgba;
        int w, h;
        
        if(ExtractVideoFrame(path, timestamp, rgba, w, h)){
            // Hash this frame
            std::vector<uint8_t> frameHash(32);
            uint8_t* d_data = nullptr;
            if(cudaMalloc(&d_data, rgba.size()) == cudaSuccess){
                cudaMemcpy(d_data, rgba.data(), rgba.size(), cudaMemcpyHostToDevice);
                std::vector<uint64_t> offs = {0, rgba.size()};
                std::vector<uint32_t> lens = {(uint32_t)rgba.size()};
                if(GpuHashBatch(1, d_data, rgba.size(), offs.data(), lens.data(), algo, frameHash.data(), false, nullptr, 0, 1)){
                    cudaFree(d_data);
                    frameHashes.push_back(ToHex(frameHash.data(), 32));
                    allFrameData.insert(allFrameData.end(), rgba.begin(), rgba.end());
                    continue;
                }
                cudaFree(d_data);
            }
            // CPU fallback
            CpuHashOne(rgba.data(), (uint32_t)rgba.size(), algo, frameHash.data(), 1, false, {});
            frameHashes.push_back(ToHex(frameHash.data(), 32));
            allFrameData.insert(allFrameData.end(), rgba.begin(), rgba.end());
        }
    }
    
    // Generate combined hash from all frame data
    if(!allFrameData.empty()){
        std::vector<uint8_t> combined(32);
        uint8_t* d_data = nullptr;
        if(cudaMalloc(&d_data, allFrameData.size()) == cudaSuccess){
            cudaMemcpy(d_data, allFrameData.data(), allFrameData.size(), cudaMemcpyHostToDevice);
            std::vector<uint64_t> offs = {0, allFrameData.size()};
            std::vector<uint32_t> lens = {(uint32_t)allFrameData.size()};
            if(GpuHashBatch(1, d_data, allFrameData.size(), offs.data(), lens.data(), algo, combined.data(), false, nullptr, 0, 1)){
                cudaFree(d_data);
                combinedHash = ToHex(combined.data(), 32);
                return true;
            }
            cudaFree(d_data);
        }
        // CPU fallback
        CpuHashOne(allFrameData.data(), (uint32_t)allFrameData.size(), algo, combined.data(), 1, false, {});
        combinedHash = ToHex(combined.data(), 32);
        return true;
    }
    
    return false;
}

// ================= APP STATE & UTILITIES =================
static const wchar_t* ALGO_NAME[4]={L"MD5",L"SHA-1",L"SHA-256",L"SHA3-256"};

struct Result { std::wstring name,algo,hex; int match; };

struct Job {
    int mode=0;   // 0=text, 1=files, 2=bench, 3=chunk, 4=dict, 5=baseline, 6=verify, 7=imgdupes, 8=imgsim
    int algo=2;
    std::wstring verify, scanPath, dictPath, refImage;
    std::vector<std::wstring> paths;
    std::string text;
    bool hmac=false, useSalt=false, upper=false;
    std::vector<uint8_t> key, salt;
    uint32_t rounds=1, chunk=4096;
    int thresh=10;
};

static CRITICAL_SECTION g_cs;
static std::vector<Result> g_new;
static std::vector<std::pair<std::wstring,std::wstring>> g_pairs;
static HWND g_hwnd=nullptr;
static volatile LONG g_busy=0;
static volatile bool g_cancel=false;
static std::wstring g_verify;
static bool g_upper=false;

#define WM_RESULTS   (WM_APP+1)
#define WM_STATUS    (WM_APP+2)
#define WM_PROGRESS  (WM_APP+3)
#define WM_FINISHED  (WM_APP+4)

static void PostStatus(const wchar_t* fmt,...){
    wchar_t b[512]; va_list ap; va_start(ap,fmt);
    _vsnwprintf(b,500,fmt,ap); va_end(ap);
    PostMessage(g_hwnd,WM_STATUS,0,(LPARAM)_wcsdup(b));
}

static void AddResult(const std::wstring& name,const std::wstring& algo,
                      const std::wstring& hex,const std::wstring& verify)
{
    Result r; r.name=name; r.algo=algo; r.hex=hex; r.match=-1;
    if(!verify.empty()){
        std::wstring v=verify,l=hex;
        for(auto&c:v)c=towlower(c); for(auto&c:l)c=towlower(c);
        r.match=(v==l)?1:0;
    }
    EnterCriticalSection(&g_cs); g_new.push_back(r); LeaveCriticalSection(&g_cs);
    PostMessage(g_hwnd,WM_RESULTS,0,0);
}

static std::wstring ToHex(const uint8_t* p,int n){
    static const wchar_t* H=L"0123456789abcdef";
    std::wstring s; s.reserve(n*2);
    for(int i=0;i<n;i++){ s+=H[p[i]>>4]; s+=H[p[i]&15]; }
    return s;
}

static std::vector<uint8_t> HexToBytes(const std::wstring& w){
    std::vector<uint8_t> out;
    if(w.size()%2) return out;
    auto hv=[&](wchar_t c)->int{
        if(c>='0'&&c<='9') return c-'0';
        if(c>='a'&&c<='f') return c-'a'+10;
        if(c>='A'&&c<='F') return c-'A'+10;
        return -1; };
    for(size_t i=0;i<w.size();i+=2){
        int a=hv(w[i]),b=hv(w[i+1]);
        if(a<0||b<0) return std::vector<uint8_t>();
        out.push_back((uint8_t)(a*16+b));
    }
    return out;
}

static uint64_t FileSize(const std::wstring& path){
    WIN32_FILE_ATTRIBUTE_DATA a;
    if(!GetFileAttributesExW(path.c_str(),GetFileExInfoStandard,&a)) return 0;
    return ((uint64_t)a.nFileSizeHigh<<32)|a.nFileSizeLow;
}

static std::string WToUtf8(const std::wstring& w){
    int n=WideCharToMultiByte(CP_UTF8,0,w.c_str(),(int)w.size(),nullptr,0,nullptr,nullptr);
    std::string s(n,0);
    WideCharToMultiByte(CP_UTF8,0,w.c_str(),(int)w.size(),&s[0],n,nullptr,nullptr);
    return s;
}

static std::wstring U8ToW(const std::string& s){
    int n=MultiByteToWideChar(CP_UTF8,0,s.c_str(),(int)s.size(),nullptr,0);
    std::wstring w(n,0);
    MultiByteToWideChar(CP_UTF8,0,s.c_str(),(int)s.size(),&w[0],n);
    return w;
}

static void CollectFiles(const std::wstring& root, std::vector<std::wstring>& out){
    WIN32_FIND_DATAW fd;
    HANDLE h=FindFirstFileW((root+L"\\*").c_str(),&fd);
    if(h==INVALID_HANDLE_VALUE) return;
    do{
        if(wcscmp(fd.cFileName,L".")==0||wcscmp(fd.cFileName,L"..")==0) continue;
        std::wstring full=root+L"\\"+fd.cFileName;
        if(fd.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY) CollectFiles(full,out);
        else out.push_back(full);
    }while(FindNextFileW(h,&fd));
    FindClose(h);
}


// ================= BATCH HELPER =================
static void HashAndAdd(int count, uint8_t* buf, uint64_t bytes,
                       const std::vector<uint64_t>& offs, const std::vector<uint32_t>& lens,
                       int algo, const std::vector<std::wstring>& names, bool gpu, const Job& job)
{
    int nAlgo=(algo==-1)?4:1;
    std::vector<uint8_t> out((size_t)count*32);
    for(int p=0;p<nAlgo;p++){
        int a=(algo==-1)?p:algo;
        bool ok=false;
        if(gpu) ok=GpuHashBatch(count,buf,bytes,offs.data(),lens.data(),a,out.data(),
                                job.hmac,job.key.data(),(int)job.key.size(),job.rounds);
        if(!ok){
            if(gpu) PostStatus(L"GPU fail (%hs) -> CPU fallback",g_cudaErr);
            for(int i=0;i<count;i++)
                CpuHashOne(buf+offs[i],lens[i],a,out.data()+(size_t)i*32,job.rounds,job.hmac,job.key);
        }
        for(int i=0;i<count;i++)
            AddResult(names[i],ALGO_NAME[a],ToHex(out.data()+(size_t)i*32,DIG[a]),g_verify);
    }
}

// ================= WORKER: FILES =================
static void RunFiles(const std::vector<std::wstring>& paths,const Job& job){
    bool gpu=GpuAvailable();
    if(!gpu) PostStatus(L"No CUDA GPU - CPU mode");
    size_t total=paths.size(),done=0,i=0;
    const uint64_t BATCH=256ull<<20;
    size_t saltLen=job.useSalt?job.salt.size():0;
    while(i<total && !g_cancel){
        while(i<total && FileSize(paths[i])>(1024ull<<20)){
            std::vector<uint8_t> dig(32);
            int nA=(job.algo==-1)?4:1;
            for(int p=0;p<nA;p++){
                int a=(job.algo==-1)?p:job.algo;
                if(a<=2){
                    if(CpuHashFile(paths[i].c_str(),a,dig.data()))
                        AddResult(paths[i].substr(paths[i].find_last_of(L"\\/")+1),ALGO_NAME[a],
                                  ToHex(dig.data(),DIG[a]),g_verify);
                } else {
                    uint64_t sz=FileSize(paths[i]);
                    if(sz<=(256ull<<20)){
                        std::vector<uint8_t> buf((size_t)sz+1);
                        FILE* f=_wfopen(paths[i].c_str(),L"rb");
                        bool ok=f&&fread(buf.data(),1,(size_t)sz,f)==(size_t)sz;
                        if(f) fclose(f);
                        if(ok){
                            std::vector<uint8_t> d(32);
                            dev_hash(3,buf.data(),(uint32_t)sz,d.data(),job.rounds);
                            AddResult(paths[i].substr(paths[i].find_last_of(L"\\/")+1),ALGO_NAME[3],
                                      ToHex(d.data(),32),g_verify);
                        }
                    } else AddResult(paths[i].substr(paths[i].find_last_of(L"\\/")+1),
                                     ALGO_NAME[3],L"too large for CPU SHA3",g_verify);
                }
            }
            i++; done++;
            PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(done*100/total),0);
        }
        if(i>=total) break;
        std::vector<uint64_t> offs; std::vector<uint32_t> lens; std::vector<std::wstring> names;
        offs.push_back(0); uint64_t tot=0; size_t j=i;
        while(j<total){
            uint64_t sz=FileSize(paths[j]);
            if(sz>(1024ull<<20)) break;
            if(j>i && tot+saltLen+sz>BATCH) break;
            tot+=saltLen+sz; lens.push_back((uint32_t)(saltLen+sz)); offs.push_back(tot);
            names.push_back(paths[j].substr(paths[j].find_last_of(L"\\/")+1));
            j++;
        }
        int count=(int)lens.size();
        if(count>0){
            std::vector<uint8_t> buf((size_t)tot?(size_t)tot:1);
            for(int k=0;k<count;k++){
                uint8_t* dst=buf.data()+offs[k];
                if(saltLen) memcpy(dst,job.salt.data(),saltLen);
                FILE* f=_wfopen(paths[i+k].c_str(),L"rb");
                if(f){ fread(dst+saltLen,1,lens[k]-(uint32_t)saltLen,f); fclose(f); }
            }
            HashAndAdd(count,buf.data(),tot,offs,lens,job.algo,names,gpu,job);
        }
        done+=count; i=j;
        PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(done*100/total),0);
    }
}




bool GpuAvailable(){ int n=0; return cudaGetDeviceCount(&n)==cudaSuccess && n>0; }

// ================= WORKER: CHUNK SCAN =================
static void RunChunkScan(const Job& job){
    uint32_t chunk=mx(64u,job.chunk);
    if(chunk>(1u<<20)) chunk=1u<<20;
    int a=(job.algo==-1)?2:job.algo;
    FILE* f=_wfopen(job.scanPath.c_str(),L"rb");
    if(!f){ PostStatus(L"Cannot open file"); return; }
    FILE* csv=_wfopen(L"chunk_map.csv",L"wb");
    if(csv) fprintf(csv,"\xEF\xBB\xBFoffset,algorithm,hash\n");
    bool gpu=GpuAvailable();
    uint64_t fs=FileSize(job.scanPath), off=0, nChunks=0;
    std::vector<uint8_t> buf(256ull<<20);
    while(!g_cancel){
        size_t want=(size_t)mn((long long)(fs-off),(256ll<<20));
        if(want==0) break;
        size_t got=fread(buf.data(),1,want,f);
        if(got==0) break;
        int cnt=(int)((got+chunk-1)/chunk);
        std::vector<uint64_t> offs(cnt+1); std::vector<uint32_t> lens(cnt);
        for(int i=0;i<cnt;i++){
            uint64_t s2=(uint64_t)i*chunk;
            lens[i]=(uint32_t)mn(got-s2,(uint64_t)chunk);
            offs[i]=s2;
        }
        offs[cnt]=got;
        std::vector<uint8_t> out((size_t)cnt*32);
        bool ok=false;
        if(gpu) ok=GpuHashBatch(cnt,buf.data(),got,offs.data(),lens.data(),a,out.data(),false,nullptr,0,1);
        if(!ok) for(int i=0;i<cnt;i++)
            CpuHashOne(buf.data()+offs[i],lens[i],a,out.data()+(size_t)i*32,1,false,std::vector<uint8_t>());
        if(csv) for(int i=0;i<cnt;i++){
            std::string h=WToUtf8(ToHex(out.data()+(size_t)i*32,DIG[a]));
            fprintf(csv,"0x%llx,%ls,%s\n",(unsigned long long)(off+offs[i]),ALGO_NAME[a],h.c_str());
        }
        nChunks+=cnt; off+=got;
        PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(off*100/mx(fs,(uint64_t)1)),0);
    }
    fclose(f); if(csv) fclose(csv);
    AddResult(L"CHUNK MAP",L"CSV",L"chunk_map.csv ("+std::to_wstring(nChunks)+L" chunks)",g_verify);
}

// ================= WORKER: DICTIONARY =================
static void RunDict(const Job& job){
    std::ifstream in(job.dictPath,std::ios::binary);
    if(!in){ PostStatus(L"Cannot open wordlist"); return; }
    bool gpu=GpuAvailable();
    if(!gpu) PostStatus(L"No CUDA GPU - CPU mode (slow)");
    int nA=(job.algo==-1)?4:1;
    std::vector<std::vector<uint8_t>> targets(nA);
    if(!g_verify.empty())
        for(int p=0;p<nA;p++) targets[p]=HexToBytes(g_verify);
    size_t saltLen=job.useSalt?job.salt.size():0;
    std::string line;
    uint64_t total=0,matches=0;
    LARGE_INTEGER t0,freq; QueryPerformanceFrequency(&freq); QueryPerformanceCounter(&t0);
    bool done=false;
    while(!done && !g_cancel){
        std::vector<std::string> ls; uint64_t tot=0;
        const uint64_t MAXB=384ull<<20; const int MAXL=2000000;
        while((int)ls.size()<MAXL && tot<MAXB){
            if(!std::getline(in,line)){ done=true; break; }
            while(!line.empty()&&(line.back()=='\r'||line.back()==' ')) line.pop_back();
            if(line.empty()) continue;
            if(job.hmac && line.size()>512) continue;
            ls.push_back(line);
            tot+=saltLen+line.size();
        }
        int cnt=(int)ls.size();
        if(cnt==0) break;
        std::vector<uint64_t> offs(cnt+1); std::vector<uint32_t> lens(cnt);
        offs[0]=0;
        for(int i=0;i<cnt;i++){ lens[i]=(uint32_t)(saltLen+ls[i].size()); offs[i+1]=offs[i]+lens[i]; }
        std::vector<uint8_t> buf((size_t)tot?(size_t)tot:1);
        for(int i=0;i<cnt;i++){
            uint8_t* dst=buf.data()+offs[i];
            if(saltLen) memcpy(dst,job.salt.data(),saltLen);
            memcpy(dst+saltLen,ls[i].data(),ls[i].size());
        }
        std::vector<uint8_t> out((size_t)cnt*32);
        for(int p=0;p<nA;p++){
            int a=(job.algo==-1)?p:job.algo;
            bool ok=false;
            if(gpu) ok=GpuHashBatch(cnt,buf.data(),tot,offs.data(),lens.data(),a,out.data(),
                                    job.hmac,job.key.data(),(int)job.key.size(),job.rounds);
            if(!ok) for(int i=0;i<cnt;i++)
                CpuHashOne(buf.data()+offs[i],lens[i],a,out.data()+(size_t)i*32,job.rounds,job.hmac,job.key);
            total+=cnt;
            if(!targets[p].empty() && (int)targets[p].size()==DIG[a]){
                for(int i=0;i<cnt;i++)
                    if(memcmp(out.data()+(size_t)i*32,targets[p].data(),DIG[a])==0){
                        matches++;
                        AddResult(L"FOUND >>>",ALGO_NAME[a],U8ToW(ls[i]),g_verify);
                    }
            }
        }
        LARGE_INTEGER now; QueryPerformanceCounter(&now);
        double el=(double)(now.QuadPart-t0.QuadPart)/freq.QuadPart;
        PostStatus(L"Dict: %llu hashed, %llu matches, %.1f M hash/s",
                   (unsigned long long)total,(unsigned long long)matches,
                   el>0?(double)total/el/1e6:0.0);
    }
    wchar_t b[256];
    swprintf(b,256,L"%llu hashed, %llu matches",(unsigned long long)total,(unsigned long long)matches);
    AddResult(L"DICT SUMMARY",L"result",b,g_verify);
}

// ================= WORKER: BENCHMARK =================
static void RunBench(const Job& job){
    const int msgs=1000000;
    PostStatus(L"Benchmark: generating %d x 64B...",msgs);
    std::vector<uint8_t> data((size_t)msgs*64);
    uint32_t seed=12345;
    for(size_t i=0;i<data.size();i++){ seed^=seed<<13;seed^=seed>>17;seed^=seed<<5; data[i]=(uint8_t)seed; }
    bool gpu=GpuAvailable();
    for(int a=0;a<4;a++){
        double g=0,c=0;
        if(gpu && GpuBench(a,msgs,data.data(),&g)){
            wchar_t b[256];
            swprintf(b,256,L"GPU: %.0f hash/s (%.1f MB/s)",g,g*64.0/1048576.0);
            AddResult(L"BENCH",ALGO_NAME[a],b,L"");
        }
        PostStatus(L"CPU bench: %ls ...",ALGO_NAME[a]);
        if(CpuBench(a,msgs,data.data(),&c)){
            wchar_t b[256];
            swprintf(b,256,L"CPU: %.0f hash/s (%.1f MB/s)",c,c*64.0/1048576.0);
            AddResult(L"BENCH",ALGO_NAME[a],b,L"");
        }
        if(g>0&&c>0){
            wchar_t b[256]; swprintf(b,256,L"GPU %.0fx FASTER",g/c);
            AddResult(L"BENCH",std::wstring(ALGO_NAME[a])+L" speedup",b,L"");
        }
    }
}

// ================= WORKER: BASELINE (Snapshot) =================
static void RunBaseline(const Job& job){
    std::vector<std::wstring> all;
    CollectFiles(job.paths[0],all);
    if(all.empty()){ PostStatus(L"No files found"); return; }
    PostStatus(L"Creating baseline snapshot for %d files...", (int)all.size());
    FILE* csv=_wfopen(L"snapshot.csv",L"wb");
    if(!csv){ PostStatus(L"Cannot create snapshot.csv"); return; }
    int a=(job.algo==-1)?2:job.algo;
    fprintf(csv,"\xEF\xBB\xBF#algo=%ls\n",ALGO_NAME[a]);
    std::string root=WToUtf8(job.paths[0]);
    fprintf(csv,"#root=%s\n",root.c_str());
    fprintf(csv,"relpath\tsize\thash\n");
    for(size_t i=0;i<all.size()&&!g_cancel;i++){
        std::wstring rel=all[i].substr(job.paths[0].size()+1);
        uint64_t sz=FileSize(all[i]);
        std::vector<uint8_t> dig(32);
        if(a<=2 && CpuHashFile(all[i].c_str(),a,dig.data())){
            std::string r=WToUtf8(rel), h=WToUtf8(ToHex(dig.data(),DIG[a]));
            fprintf(csv,"%s\t%llu\t%s\n",r.c_str(),(unsigned long long)sz,h.c_str());
        } else if(a==3 && sz<=(256ull<<20)){
            std::vector<uint8_t> buf((size_t)sz+1);
            FILE* f=_wfopen(all[i].c_str(),L"rb");
            if(f&&fread(buf.data(),1,(size_t)sz,f)==(size_t)sz){
                dev_hash(3,buf.data(),(uint32_t)sz,dig.data(),1);
                std::string r=WToUtf8(rel), h=WToUtf8(ToHex(dig.data(),32));
                fprintf(csv,"%s\t%llu\t%s\n",r.c_str(),(unsigned long long)sz,h.c_str());
            }
            if(f) fclose(f);
        }
        if((i&127)==0) PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(i*100/all.size()),0);
    }
    fclose(csv);
    AddResult(L"BASELINE CREATED",L"snapshot.csv",std::to_wstring(all.size())+L" files indexed",L"");
}

// ================= WORKER: VERIFY (Integrity Check) =================
static void RunVerify(const Job& job){
    FILE* snap=_wfopen(L"snapshot.csv",L"rb");
    if(!snap){ PostStatus(L"snapshot.csv not found"); return; }
    char line[4096]; int algo=-1; std::wstring root;
    while(fgets(line,sizeof(line),snap)){
        if(strncmp(line,"#algo=",6)==0){
            for(int i=0;i<4;i++) if(wcsstr(U8ToW(line).c_str(),ALGO_NAME[i])) algo=i;
        }
        if(strncmp(line,"#root=",6)==0){ root=U8ToW(line+6); while(!root.empty()&&root.back()<32) root.pop_back(); }
        if(line[0]!='#'&&strstr(line,"\t")) break;
    }
    if(algo<0){ fclose(snap); PostStatus(L"Invalid snapshot"); return; }
    std::map<std::wstring,std::pair<uint64_t,std::wstring>> snap_data;
    while(fgets(line,sizeof(line),snap)){
        char *p1=strchr(line,'\t'), *p2=p1?strchr(p1+1,'\t'):nullptr;
        if(!p1||!p2) continue;
        *p1=0; *p2=0;
        std::wstring rel=U8ToW(line);
        uint64_t sz=strtoull(p1+1,nullptr,10);
        std::wstring h=U8ToW(p2+1); while(!h.empty()&&h.back()<32) h.pop_back();
        snap_data[rel]={sz,h};
    }
    fclose(snap);
    std::vector<std::wstring> all;
    CollectFiles(root,all);
    std::set<std::wstring> current;
    for(auto& f:all) current.insert(f.substr(root.size()+1));
    FILE* rep=_wfopen(L"integrity_report.csv",L"wb");
    if(rep) fprintf(rep,"\xEF\xBB\xBFstatus,file,reason\n");
    int changed=0,missing=0,newf=0;
    for(auto& kv:snap_data){
        if(current.find(kv.first)==current.end()){
            missing++;
            if(rep) fprintf(rep,"MISSING,%s,\n",WToUtf8(kv.first).c_str());
            AddResult(L"MISSING",L"file",kv.first,L"");
        } else {
            std::wstring full=root+L"\\"+kv.first;
            uint64_t sz=FileSize(full);
            if(sz!=kv.second.first){
                changed++;
                if(rep) fprintf(rep,"CHANGED,%s,size mismatch\n",WToUtf8(kv.first).c_str());
            } else {
                std::vector<uint8_t> dig(32);
                bool ok=false;
                if(algo<=2) ok=CpuHashFile(full.c_str(),algo,dig.data());
                else if(sz<=(256ull<<20)){
                    std::vector<uint8_t> buf((size_t)sz+1);
                    FILE* f=_wfopen(full.c_str(),L"rb");
                    if(f&&fread(buf.data(),1,(size_t)sz,f)==(size_t)sz){
                        dev_hash(3,buf.data(),(uint32_t)sz,dig.data(),1); ok=true;
                    }
                    if(f) fclose(f);
                }
                if(ok){
                    std::wstring h=ToHex(dig.data(),DIG[algo]);
                    for(auto&c:h) c=towlower(c);
                    std::wstring exp=kv.second.second; for(auto&c:exp) c=towlower(c);
                    if(h!=exp){
                        changed++;
                        if(rep) fprintf(rep,"CHANGED,%s,hash mismatch\n",WToUtf8(kv.first).c_str());
                        AddResult(L"CHANGED",L"file",kv.first,L"");
                    }
                }
            }
        }
    }
    for(auto& f:current)
        if(snap_data.find(f)==snap_data.end()){
            newf++;
            if(rep) fprintf(rep,"NEW,%s,\n",WToUtf8(f).c_str());
        }
    if(rep) fclose(rep);
    wchar_t b[256];
    swprintf(b,256,L"%d changed, %d missing, %d new. See integrity_report.csv",changed,missing,newf);
    AddResult(L"INTEGRITY CHECK",L"result",b,L"");
}

// ================= WORKER: IMAGE DUPLICATES =================
static void RunImageDupes(const Job& job){
    std::vector<std::wstring> all;
    CollectFiles(job.paths[0],all);
    std::vector<std::wstring> files;
    for(auto&f:all) if(IsImageExt(f)) files.push_back(f);
    if(files.empty()){ PostStatus(L"No images found"); return; }
    int N=(int)files.size();
    PostStatus(L"Decoding %d images (WIC offline engine)...",N);
    
    struct CI { std::vector<uint8_t> g32,g98; uint64_t ah,dh; bool ok; };
    std::vector<CI> cis(N);
    int bad=0;
    for(int i=0;i<N;i++){
        int w=0,h=0;
        std::vector<uint8_t> gray;
        if(DecodeGray(files[i].c_str(),gray,w,h) && w>=8 && h>=8){
            ResizeGray(gray,w,h,32,32,cis[i].g32);
            ResizeGray(gray,w,h,9,8,cis[i].g98);
            cis[i].ah=AHashOf(cis[i].g32);
            cis[i].dh=DHashOf(cis[i].g98);
            cis[i].ok=true;
        } else { cis[i].ok=false; bad++; }
        if((i&127)==0) PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(i*50/N),0);
    }
    
    std::vector<uint64_t> ph(N,0);
    const int PB=4096;
    std::vector<float> pack;
    std::vector<int> pidx;
    for(int i=0;i<N;i++){
        if(!cis[i].ok) continue;
        for(int k=0;k<1024;k++) pack.push_back(cis[i].g32[k]/255.0f);
        pidx.push_back(i);
        if((int)pidx.size()==PB){
            std::vector<uint64_t> out(pidx.size());
            if(!GpuPHashBatch((int)pidx.size(),pack.data(),out.data())){
                PostStatus(L"GPU pHash fail -> CPU fallback");
                std::vector<float> cb(1024);
                for(int u=0;u<32;u++)for(int x=0;x<32;x++)
                    cb[u*32+x]=(float)((u==0?sqrt(1.0/32.0):sqrt(2.0/32.0))*cos((2*x+1)*u*3.14159265358979/64.0));
                for(size_t q=0;q<pidx.size();q++) out[q]=phash_one(pack.data()+(size_t)q*1024,cb.data());
            }
            for(size_t q=0;q<pidx.size();q++) ph[pidx[q]]=out[q];
            pack.clear(); pidx.clear();
            PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(50+25*(int)pidx.size()/N),0);
        }
    }
    if(!pidx.empty()){
        std::vector<uint64_t> out(pidx.size());
        if(!GpuPHashBatch((int)pidx.size(),pack.data(),out.data())){
            std::vector<float> cb(1024);
            for(int u=0;u<32;u++)for(int x=0;x<32;x++)
                cb[u*32+x]=(float)((u==0?sqrt(1.0/32.0):sqrt(2.0/32.0))*cos((2*x+1)*u*3.14159265358979/64.0));
            for(size_t q=0;q<pidx.size();q++) out[q]=phash_one(pack.data()+(size_t)q*1024,cb.data());
        }
        for(size_t q=0;q<pidx.size();q++) ph[pidx[q]]=out[q];
    }


    
    FILE* hc=_wfopen(L"image_hashes.csv",L"wb");
    if(hc){
        fprintf(hc,"\xEF\xBB\xBF");  // UTF-8 BOM
        fprintf(hc,"file,phash,ahash,dhash\n");
        for(int i=0;i<N;i++) if(cis[i].ok){
            std::string p=WToUtf8(files[i]);
            std::string a=WToUtf8(ToHex((uint8_t*)&ph[i],8));
            std::string b=WToUtf8(ToHex((uint8_t*)&cis[i].ah,8));
            std::string c=WToUtf8(ToHex((uint8_t*)&cis[i].dh,8));
            fprintf(hc,"%s,%s,%s,%s\n",p.c_str(),a.c_str(),b.c_str(),c.c_str());
        }
        fclose(hc);
    }
    
    PostStatus(L"GPU pairwise comparison: %lld pairs...", (long long)N*(N-1)/2);
    std::vector<std::pair<std::pair<int,int>,int>> matches;
    bool ok=false;
    if(N>1 && GpuAvailable()) ok=GpuFindPairs(ph.data(),N,job.thresh,matches);
    if(!ok && N>1 && N<=3000){
        for(int i=0;i<N;i++)for(int j=i+1;j<N;j++){
            int d=pop64(ph[i]^ph[j]);
            if(d<=job.thresh) matches.push_back({{i,j},d});
        }
    }
    std::sort(matches.begin(),matches.end(),[](auto&a,auto&b){return a.second<b.second;});
    
    FILE* csv=_wfopen(L"duplicates.csv",L"wb");
    if(csv) fprintf(csv,"\xEF\xBB\xBFsimilarity%%,hamming,fileA,fileB,phashA,phashB\n");
    EnterCriticalSection(&g_cs); g_pairs.clear(); LeaveCriticalSection(&g_cs);
    int shown=0;
    for(auto&m:matches){
        double sim=(63.0-m.second)*100.0/63.0;
        wchar_t sb[32]; swprintf(sb,32,L"%.1f%%",sim);
        std::wstring A=files[m.first.first], B=files[m.first.second];
        AddResult(std::wstring(sb)+L" SIMILAR",L"pHash",
                  A.substr(A.find_last_of(L"\\/")+1)+L"  <->  "+B.substr(B.find_last_of(L"\\/")+1),L"");
        EnterCriticalSection(&g_cs); g_pairs.push_back({A,B}); LeaveCriticalSection(&g_cs);
        if(csv){
            std::string pa=WToUtf8(A),pb=WToUtf8(B);
            std::string ha=WToUtf8(ToHex((uint8_t*)&ph[m.first.first],8));
            std::string hb=WToUtf8(ToHex((uint8_t*)&ph[m.first.second],8));
            fprintf(csv,"%.1f,%d,%s,%s,%s,%s\n",sim,m.second,pa.c_str(),pb.c_str(),ha.c_str(),hb.c_str());
        }
        if(++shown>=500) break;
    }
    if(csv) fclose(csv);
    wchar_t b[256];
    swprintf(b,256,L"%d images (%d unreadable), %d pairs (threshold %d). duplicates.csv + image_hashes.csv",
             N,bad,(int)matches.size(),job.thresh);
    AddResult(L"IMAGE SCAN SUMMARY",L"pHash",b,L"");
}

// ================= WORKER: IMAGE SIMILAR (Find matches to reference) =================
static void RunImageSim(const Job& job){
    std::vector<uint8_t> gray; int w,h;
    if(!DecodeGray(job.refImage.c_str(),gray,w,h)){ PostStatus(L"Cannot decode reference"); return; }
    std::vector<uint8_t> g32; ResizeGray(gray,w,h,32,32,g32);
    std::vector<float> pack(1024); for(int i=0;i<1024;i++) pack[i]=g32[i]/255.0f;
    std::vector<uint64_t> rh(1); 
    if(!GpuPHashBatch(1,pack.data(),rh.data())){
        std::vector<float> cb(1024);
        for(int u=0;u<32;u++)for(int x=0;x<32;x++)
            cb[u*32+x]=(float)((u==0?sqrt(1.0/32.0):sqrt(2.0/32.0))*cos((2*x+1)*u*3.14159265358979/64.0));
        rh[0]=phash_one(pack.data(),cb.data());
    }
    
    std::vector<std::wstring> all;
    CollectFiles(job.paths[0],all);
    std::vector<std::wstring> files;
    for(auto&f:all) if(IsImageExt(f)) files.push_back(f);
    int N=(int)files.size();
    if(N==0){ PostStatus(L"No images"); return; }
    
    std::vector<uint64_t> ph(N);
    for(int i=0;i<N;i++){
        std::vector<uint8_t> g; int tw,th;
        if(DecodeGray(files[i].c_str(),g,tw,th)){
            std::vector<uint8_t> g2; ResizeGray(g,tw,th,32,32,g2);
            std::vector<float> p(1024); for(int k=0;k<1024;k++) p[k]=g2[k]/255.0f;
            std::vector<uint64_t> h(1);
            if(!GpuPHashBatch(1,p.data(),h.data())){
                std::vector<float> cb(1024);
                for(int u=0;u<32;u++)for(int x=0;x<32;x++)
                    cb[u*32+x]=(float)((u==0?sqrt(1.0/32.0):sqrt(2.0/32.0))*cos((2*x+1)*u*3.14159265358979/64.0));
                h[0]=phash_one(p.data(),cb.data());
            }
            ph[i]=h[0];
        }
        if((i&127)==0) PostMessage(g_hwnd,WM_PROGRESS,(WPARAM)(i*100/N),0);
    }
    
    std::vector<int> dist(N);
    if(!GpuRefDist(ph.data(),N,rh[0],dist.data()))
        for(int i=0;i<N;i++) dist[i]=pop64(ph[i]^rh[0]);
    
    std::vector<std::pair<int,int>> ranked;
    for(int i=0;i<N;i++) ranked.push_back({dist[i],i});
    std::sort(ranked.begin(),ranked.end());
    
    EnterCriticalSection(&g_cs); g_pairs.clear(); LeaveCriticalSection(&g_cs);
    for(int k=0;k<mn(100,N);k++){
        int i=ranked[k].second, d=ranked[k].first;
        double sim=(63.0-d)*100.0/63.0;
        wchar_t b[128]; swprintf(b,128,L"%.1f%% similar",sim);
        AddResult(b,L"pHash",files[i].substr(files[i].find_last_of(L"\\/")+1),L"");
        EnterCriticalSection(&g_cs); g_pairs.push_back({files[i],L""}); LeaveCriticalSection(&g_cs);
    }
    AddResult(L"SIMILAR SEARCH",L"done",std::to_wstring(N)+L" images ranked by similarity",L"");
}

// ================= WORKER DISPATCHER =================
static DWORD WINAPI WorkerProc(void* param){
    Job* job=(Job*)param;
    g_cancel=false;
    
    if(job->mode==0){
        std::vector<std::wstring> names={L"text"};
        std::vector<uint8_t> buf(job->text.size()+job->salt.size());
        if(job->useSalt) memcpy(buf.data(),job->salt.data(),job->salt.size());
        memcpy(buf.data()+(job->useSalt?job->salt.size():0),job->text.data(),job->text.size());
        std::vector<uint64_t> offs={0,buf.size()};
        std::vector<uint32_t> lens={(uint32_t)buf.size()};
        HashAndAdd(1,buf.data(),buf.size(),offs,lens,job->algo,names,GpuAvailable(),*job);
    }
    else if(job->mode==1) RunFiles(job->paths,*job);
    else if(job->mode==2) RunBench(*job);
    else if(job->mode==3) RunChunkScan(*job);
    else if(job->mode==4) RunDict(*job);
    else if(job->mode==5) RunBaseline(*job);
    else if(job->mode==6) RunVerify(*job);
    else if(job->mode==7) RunImageDupes(*job);
    else if(job->mode==8) RunImageSim(*job);
    
    delete job;
    InterlockedExchange(&g_busy,0);
    PostMessage(g_hwnd,WM_FINISHED,0,0);
    return 0;
}

// ================= GUI GLOBALS & IDS =================
#define ID_TEXT 100
#define ID_ALGO 101
#define ID_HASH_TEXT 102
#define ID_HASH_FILES 103
#define ID_BENCH 104
#define ID_RESULTS 105
#define ID_STATUS 106
#define ID_PROGRESS 107
#define ID_VERIFY 108
#define ID_HMAC 109
#define ID_KEY 110
#define ID_SALT 111
#define ID_USESALT 112
#define ID_ROUNDS 113
#define ID_CHUNK 114
#define ID_CHUNKSCAN 115
#define ID_DICT 116
#define ID_BASELINE 117
#define ID_VERIFYBTN 118
#define ID_IMGDUPES 119
#define ID_IMGSIM 120
#define ID_THRESH 121
#define ID_CANCEL 122
#define ID_PIXELHASH 123
#define ID_FRAMEHASH 124

static HWND g_text,g_algo,g_results,g_status,g_progress,g_verifyText,g_hmac,g_key,g_salt,g_useSalt,g_rounds,g_chunk,g_thresh;
static HFONT g_font,g_fontBold;
static HBRUSH g_bgBrush,g_editBrush;

// ================= GUI HELPERS =================
static void EnableControls(bool en){
    EnableWindow(g_text,en);
    EnableWindow(g_algo,en);
    EnableWindow(GetDlgItem(g_hwnd,ID_HASH_TEXT),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_HASH_FILES),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_BENCH),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_CHUNKSCAN),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_DICT),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_BASELINE),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_VERIFYBTN),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_IMGDUPES),en);
    EnableWindow(GetDlgItem(g_hwnd,ID_IMGSIM),en);
    EnableWindow(g_verifyText,en);
    EnableWindow(g_hmac,en);
    EnableWindow(g_key,en);
    EnableWindow(g_useSalt,en);
    EnableWindow(g_salt,en);
    EnableWindow(g_rounds,en);
    EnableWindow(g_chunk,en);
    EnableWindow(g_thresh,en);
    ShowWindow(GetDlgItem(g_hwnd,ID_CANCEL),en?SW_HIDE:SW_SHOW);
}

static Job* CollectJob(){
    Job* j=new Job();
    int sel=SendMessage(g_algo,CB_GETCURSEL,0,0);
    j->algo=(sel==4)?-1:sel;
    
    wchar_t buf[2048];
    GetWindowTextW(g_verifyText,buf,2048);
    j->verify=buf;
    g_verify=j->verify;
    
    j->hmac=SendMessage(g_hmac,BM_GETCHECK,0,0)==BST_CHECKED;
    if(j->hmac){
        GetWindowTextW(g_key,buf,2048);
        std::string k=WToUtf8(buf);
        j->key.assign(k.begin(),k.end());
    }
    
    j->useSalt=SendMessage(g_useSalt,BM_GETCHECK,0,0)==BST_CHECKED;
    if(j->useSalt){
        GetWindowTextW(g_salt,buf,2048);
        std::string s=WToUtf8(buf);
        j->salt.assign(s.begin(),s.end());
    }
    
    GetWindowTextW(g_rounds,buf,32);
    j->rounds=mx(1u,(uint32_t)_wtoi(buf));
    
    GetWindowTextW(g_chunk,buf,32);
    j->chunk=mx(64u,(uint32_t)_wtoi(buf));
    
    GetWindowTextW(g_thresh,buf,32);
    j->thresh=mx(0,mn(63,_wtoi(buf)));
    
    return j;
}

static void StartJob(Job* j){
    if(InterlockedCompareExchange(&g_busy,1,0)!=0){ delete j; return; }
    SendMessage(g_results,LB_RESETCONTENT,0,0);
    SendMessage(g_progress,PBM_SETPOS,0,0);
    SetWindowTextW(g_status,L"Working...");
    EnableControls(false);
    CreateThread(nullptr,0,WorkerProc,j,0,nullptr);
}


// ================= WINDOW PROCEDURE =================
static LRESULT CALLBACK WndProc(HWND hwnd,UINT msg,WPARAM wp,LPARAM lp){
    switch(msg){
    case WM_CREATE:{
        g_hwnd=hwnd;
        InitializeCriticalSection(&g_cs);
        HINSTANCE h=GetModuleHandle(nullptr);
        g_font=CreateFontW(-14,0,0,0,FW_NORMAL,0,0,0,0,0,0,0,0,L"Segoe UI");
        g_fontBold=CreateFontW(-14,0,0,0,FW_BOLD,0,0,0,0,0,0,0,0,L"Segoe UI");
        g_bgBrush=CreateSolidBrush(RGB(30,30,30));
        g_editBrush=CreateSolidBrush(RGB(45,45,45));
        
        int y=10;
        CreateWindowW(L"STATIC",L"GPU HASHER ULTRA - 100% OFFLINE",WS_CHILD|WS_VISIBLE|SS_CENTER,
                      10,y,760,30,hwnd,0,h,0);
        y+=35;
        
        CreateWindowW(L"STATIC",L"Text/Password:",WS_CHILD|WS_VISIBLE,10,y,120,20,hwnd,0,h,0);
        g_text=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"",WS_CHILD|WS_VISIBLE|ES_AUTOHSCROLL,
                               130,y,500,22,hwnd,(HMENU)ID_TEXT,h,0);
        CreateWindowW(L"BUTTON",L"Hash Text",WS_CHILD|WS_VISIBLE|BS_DEFPUSHBUTTON,
                      640,y,130,24,hwnd,(HMENU)ID_HASH_TEXT,h,0);
        y+=30;
        
        CreateWindowW(L"STATIC",L"Algorithm:",WS_CHILD|WS_VISIBLE,10,y,120,20,hwnd,0,h,0);
        g_algo=CreateWindowW(L"COMBOBOX",L"",WS_CHILD|WS_VISIBLE|CBS_DROPDOWNLIST,
                             130,y,120,200,hwnd,(HMENU)ID_ALGO,h,0);
        SendMessageW(g_algo,CB_ADDSTRING,0,(LPARAM)L"MD5");
        SendMessageW(g_algo,CB_ADDSTRING,0,(LPARAM)L"SHA-1");
        SendMessageW(g_algo,CB_ADDSTRING,0,(LPARAM)L"SHA-256");
        SendMessageW(g_algo,CB_ADDSTRING,0,(LPARAM)L"SHA3-256");
        SendMessageW(g_algo,CB_ADDSTRING,0,(LPARAM)L"ALL (4 algos)");
        SendMessage(g_algo,CB_SETCURSEL,2,0);
        
        CreateWindowW(L"STATIC",L"Rounds:",WS_CHILD|WS_VISIBLE,260,y,60,20,hwnd,0,h,0);
        g_rounds=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"1",WS_CHILD|WS_VISIBLE|ES_NUMBER,
                                 320,y,50,22,hwnd,(HMENU)ID_ROUNDS,h,0);
        
        CreateWindowW(L"BUTTON",L"Hash Files/Folder",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_HASH_FILES,h,0);
        y+=30;
        
        CreateWindowW(L"STATIC",L"Verify Hash:",WS_CHILD|WS_VISIBLE,10,y,120,20,hwnd,0,h,0);
        g_verifyText=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"",WS_CHILD|WS_VISIBLE|ES_AUTOHSCROLL,
                                 130,y,500,22,hwnd,(HMENU)ID_VERIFY,h,0);
        CreateWindowW(L"BUTTON",L"Benchmark",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_BENCH,h,0);
        y+=30;
        
        g_hmac=CreateWindowW(L"BUTTON",L"HMAC mode",WS_CHILD|WS_VISIBLE|BS_AUTOCHECKBOX,
                             10,y,120,20,hwnd,(HMENU)ID_HMAC,h,0);
        CreateWindowW(L"STATIC",L"Key:",WS_CHILD|WS_VISIBLE,130,y,40,20,hwnd,0,h,0);
        g_key=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"secret",WS_CHILD|WS_VISIBLE|ES_AUTOHSCROLL,
                              170,y,200,22,hwnd,(HMENU)ID_KEY,h,0);
        
        CreateWindowW(L"BUTTON",L"Chunk Scan",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_CHUNKSCAN,h,0);
        y+=30;
        
        g_useSalt=CreateWindowW(L"BUTTON",L"Use Salt",WS_CHILD|WS_VISIBLE|BS_AUTOCHECKBOX,
                                10,y,120,20,hwnd,(HMENU)ID_USESALT,h,0);
        CreateWindowW(L"STATIC",L"Salt:",WS_CHILD|WS_VISIBLE,130,y,40,20,hwnd,0,h,0);
        g_salt=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"",WS_CHILD|WS_VISIBLE|ES_AUTOHSCROLL,
                               170,y,200,22,hwnd,(HMENU)ID_SALT,h,0);
        
        CreateWindowW(L"BUTTON",L"Wordlist Attack",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_DICT,h,0);
        y+=30;
        
        CreateWindowW(L"STATIC",L"Chunk size:",WS_CHILD|WS_VISIBLE,10,y,100,20,hwnd,0,h,0);
        g_chunk=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"4096",WS_CHILD|WS_VISIBLE|ES_NUMBER,
                                110,y,70,22,hwnd,(HMENU)ID_CHUNK,h,0);
        
        CreateWindowW(L"STATIC",L"Image thresh:",WS_CHILD|WS_VISIBLE,190,y,100,20,hwnd,0,h,0);
        g_thresh=CreateWindowExW(WS_EX_CLIENTEDGE,L"EDIT",L"10",WS_CHILD|WS_VISIBLE|ES_NUMBER,
                                 290,y,50,22,hwnd,(HMENU)ID_THRESH,h,0);
        
        CreateWindowW(L"BUTTON",L"Create Baseline",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_BASELINE,h,0);
        y+=30;
        
        CreateWindowW(L"BUTTON",L"Verify Snapshot",WS_CHILD|WS_VISIBLE,
                      640,y,130,24,hwnd,(HMENU)ID_VERIFYBTN,h,0);
        y+=30;
        
        CreateWindowW(L"BUTTON",L"Find Image Duplicates",WS_CHILD|WS_VISIBLE,
                      10,y,180,28,hwnd,(HMENU)ID_IMGDUPES,h,0);
        CreateWindowW(L"BUTTON",L"Find Similar Images",WS_CHILD|WS_VISIBLE,
                      200,y,180,28,hwnd,(HMENU)ID_IMGSIM,h,0);
        
        // NEW: Pixel Hash and Frame Hash buttons
        CreateWindowW(L"BUTTON",L"Pixel Hash (Image)",WS_CHILD|WS_VISIBLE,
                      390,y,120,28,hwnd,(HMENU)ID_PIXELHASH,h,0);
        CreateWindowW(L"BUTTON",L"Frame Hash (Video)",WS_CHILD|WS_VISIBLE,
                      520,y,120,28,hwnd,(HMENU)ID_FRAMEHASH,h,0);
        
        CreateWindowW(L"BUTTON",L"CANCEL",WS_CHILD|BS_DEFPUSHBUTTON,
                      650,y,120,28,hwnd,(HMENU)ID_CANCEL,h,0);
        y+=35;
        
        CreateWindowW(L"STATIC",L"Results (double-click image pairs to open):",WS_CHILD|WS_VISIBLE,
                      10,y,500,20,hwnd,0,h,0);
        y+=25;
        
        g_results=CreateWindowExW(WS_EX_CLIENTEDGE,L"LISTBOX",L"",
                                  WS_CHILD|WS_VISIBLE|LBS_NOTIFY|WS_VSCROLL|LBS_HASSTRINGS|LBS_OWNERDRAWFIXED,
                                  10,y,760,250,hwnd,(HMENU)ID_RESULTS,h,0);
        y+=255;
        
        g_progress=CreateWindowW(PROGRESS_CLASSW,L"",WS_CHILD|WS_VISIBLE,
                                 10,y,760,20,hwnd,(HMENU)ID_PROGRESS,h,0);
        y+=25;
        
        g_status=CreateWindowW(L"STATIC",GpuInfoString().c_str(),WS_CHILD|WS_VISIBLE,
                               10,y,760,20,hwnd,(HMENU)ID_STATUS,h,0);
        
        for(HWND c=GetWindow(hwnd,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) SendMessage(c,WM_SETFONT,(WPARAM)g_font,0);
        SendMessage(GetDlgItem(hwnd,0),WM_SETFONT,(WPARAM)g_fontBold,0);
        break;
    }
    
    case WM_CTLCOLORSTATIC:
    case WM_CTLCOLOREDIT:{
        HDC dc=(HDC)wp;
        SetTextColor(dc,RGB(220,220,220));
        SetBkColor(dc,RGB(45,45,45));
        return (LRESULT)g_editBrush;
    }
    
    case WM_CTLCOLORLISTBOX:{
        HDC dc=(HDC)wp;
        SetTextColor(dc,RGB(220,220,220));
        SetBkColor(dc,RGB(40,40,40));
        return (LRESULT)CreateSolidBrush(RGB(40,40,40));
    }
    
    case WM_DRAWITEM:{
        DRAWITEMSTRUCT* di=(DRAWITEMSTRUCT*)lp;
        if(di->CtlID!=ID_RESULTS) break;
        HDC dc=di->hDC;
        RECT rc=di->rcItem;
        bool sel=(di->itemState&ODS_SELECTED)!=0;
        FillRect(dc,&rc,(HBRUSH)(sel?CreateSolidBrush(RGB(60,100,160)):CreateSolidBrush(RGB(40,40,40))));
        if(di->itemID!=(UINT)-1){
            wchar_t buf[2048];
            SendMessage(di->hwndItem,LB_GETTEXT,di->itemID,(LPARAM)buf);
            SetTextColor(dc,RGB(220,220,220));
            SetBkMode(dc,TRANSPARENT);
            DrawTextW(dc,buf,-1,&rc,DT_SINGLELINE|DT_VCENTER|DT_LEFT);
        }
        return TRUE;
    }
    
    case WM_COMMAND:{
        int id=LOWORD(wp), code=HIWORD(wp);
        
        if(id==ID_HASH_TEXT){
            Job* j=CollectJob();
            j->mode=0;
            wchar_t buf[8192];
            GetWindowTextW(g_text,buf,8192);
            j->text=WToUtf8(buf);
            StartJob(j);
        }
        else if(id==ID_HASH_FILES){
            Job* j=CollectJob();
            j->mode=1;
            BROWSEINFOW bi={hwnd,nullptr,nullptr,L"Select files or folder",BIF_RETURNONLYFSDIRS|BIF_NEWDIALOGSTYLE};
            LPITEMIDLIST pid=SHBrowseForFolderW(&bi);
            if(pid){
                wchar_t path[MAX_PATH];
                if(SHGetPathFromIDListW(pid,path)){
                    std::vector<std::wstring> all;
                    CollectFiles(path,all);
                    j->paths=all;
                    StartJob(j);
                } else delete j;
                CoTaskMemFree(pid);
            } else delete j;
        }
        else if(id==ID_BENCH){
            Job* j=CollectJob();
            j->mode=2;
            StartJob(j);
        }
        else if(id==ID_CHUNKSCAN){
            Job* j=CollectJob();
            j->mode=3;
            wchar_t path[MAX_PATH]=L"";
            OPENFILENAMEW ofn={sizeof(ofn),hwnd,0,L"All Files\0*.*\0",0,0,0,path,MAX_PATH,0,0,0,0,
                               OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST,0,0,0,0,0,0};
            if(GetOpenFileNameW(&ofn)){
                j->scanPath=path;
                StartJob(j);
            } else delete j;
        }
        else if(id==ID_DICT){
            Job* j=CollectJob();
            j->mode=4;
            wchar_t path[MAX_PATH]=L"";
            OPENFILENAMEW ofn={sizeof(ofn),hwnd,0,L"Text Files\0*.txt\0All Files\0*.*\0",0,0,0,path,MAX_PATH,0,0,0,0,
                               OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST,0,0,0,0,0,0};
            if(GetOpenFileNameW(&ofn)){
                j->dictPath=path;
                StartJob(j);
            } else delete j;
        }
        else if(id==ID_BASELINE){
            Job* j=CollectJob();
            j->mode=5;
            BROWSEINFOW bi={hwnd,nullptr,nullptr,L"Select folder for baseline",BIF_RETURNONLYFSDIRS|BIF_NEWDIALOGSTYLE};
            LPITEMIDLIST pid=SHBrowseForFolderW(&bi);
            if(pid){
                wchar_t path[MAX_PATH];
                if(SHGetPathFromIDListW(pid,path)){
                    j->paths.push_back(path);
                    StartJob(j);
                } else delete j;
                CoTaskMemFree(pid);
            } else delete j;
        }
        else if(id==ID_VERIFYBTN){
            Job* j=CollectJob();
            j->mode=6;
            StartJob(j);
        }
        else if(id==ID_IMGDUPES){
            Job* j=CollectJob();
            j->mode=7;
            BROWSEINFOW bi={hwnd,nullptr,nullptr,L"Select image folder",BIF_RETURNONLYFSDIRS|BIF_NEWDIALOGSTYLE};
            LPITEMIDLIST pid=SHBrowseForFolderW(&bi);
            if(pid){
                wchar_t path[MAX_PATH];
                if(SHGetPathFromIDListW(pid,path)){
                    j->paths.push_back(path);
                    StartJob(j);
                } else delete j;
                CoTaskMemFree(pid);
            } else delete j;
        }
        else if(id==ID_IMGSIM){
            Job* j=CollectJob();
            j->mode=8;
            wchar_t path[MAX_PATH]=L"";
            OPENFILENAMEW ofn={sizeof(ofn),hwnd,0,L"Images\0*.png;*.jpg;*.bmp\0All Files\0*.*\0",0,0,0,path,MAX_PATH,0,0,0,0,
                               OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST,0,0,0,0,0,0};
            if(GetOpenFileNameW(&ofn)){
                j->refImage=path;
                BROWSEINFOW bi={hwnd,nullptr,nullptr,L"Select folder to search",BIF_RETURNONLYFSDIRS|BIF_NEWDIALOGSTYLE};
                LPITEMIDLIST pid=SHBrowseForFolderW(&bi);
                if(pid){
                    wchar_t p2[MAX_PATH];
                    if(SHGetPathFromIDListW(pid,p2)){
                        j->paths.push_back(p2);
                        StartJob(j);
                    } else delete j;
                    CoTaskMemFree(pid);
                } else delete j;
            } else delete j;
        }
        else if(id==ID_PIXELHASH){
            // Pixel Hash - Select image file
            wchar_t path[MAX_PATH]=L"";
            OPENFILENAMEW ofn={sizeof(ofn),hwnd,0,L"Images\0*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.tif;*.webp\0All Files\0*.*\0",0,0,0,path,MAX_PATH,0,0,0,0,
                               OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST,0,0,0,0,0,0};
            if(GetOpenFileNameW(&ofn)){
                SetWindowTextW(g_status,L"Generating Pixel Hash...");
                SendMessage(g_progress,PBM_SETPOS,50,0);
                
                std::wstring hash = PixelHashOf(path, 2); // SHA-256
                std::wstring fname = path;
                size_t pos = fname.find_last_of(L"\\/");
                if(pos != std::wstring::npos) fname = fname.substr(pos+1);
                
                AddResult(fname, L"Pixel Hash (SHA-256)", hash, L"");
                SendMessage(g_progress,PBM_SETPOS,100,0);
                SetWindowTextW(g_status,L"Pixel Hash Complete!");
            }
        }
        else if(id==ID_FRAMEHASH){
            // Frame Hash - Select video file
            wchar_t path[MAX_PATH]=L"";
            OPENFILENAMEW ofn={sizeof(ofn),hwnd,0,L"Videos\0*.mp4;*.avi;*.mov;*.wmv;*.mkv;*.flv;*.webm;*.m4v;*.mpg;*.mpeg\0All Files\0*.*\0",0,0,0,path,MAX_PATH,0,0,0,0,
                               OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST,0,0,0,0,0,0};
            if(GetOpenFileNameW(&ofn)){
                SetWindowTextW(g_status,L"Extracting Video Frames and Generating Hashes...");
                SendMessage(g_progress,PBM_SETPOS,0,0);
                
                std::vector<std::wstring> frameHashes;
                std::wstring combinedHash;
                
                if(VideoFrameHashes(path, 5, frameHashes, combinedHash, 2)){
                    std::wstring fname = path;
                    size_t pos = fname.find_last_of(L"\\/");
                    if(pos != std::wstring::npos) fname = fname.substr(pos+1);
                    
                    // Add combined hash first
                    AddResult(fname, L"Combined Video Hash", combinedHash, L"");
                    
                    // Add individual frame hashes
                    for(size_t i = 0; i < frameHashes.size(); i++){
                        wchar_t label[64];
                        swprintf(label, 64, L"Frame %d Hash", (int)i+1);
                        AddResult(fname, label, frameHashes[i], L"");
                    }
                    
                    SendMessage(g_progress,PBM_SETPOS,100,0);
                    SetWindowTextW(g_status,L"Video Frame Hashing Complete!");
                } else {
                    SetWindowTextW(g_status,L"Error: Failed to process video");
                }
            }
        }
        else if(id==ID_CANCEL){
            g_cancel=true;
            SetWindowTextW(g_status,L"Canceling...");
        }
        else if(id==ID_RESULTS && code==LBN_DBLCLK){
            int sel=SendMessage(g_results,LB_GETCURSEL,0,0);
            if(sel>=0){
                EnterCriticalSection(&g_cs);
                if(sel<(int)g_pairs.size() && !g_pairs[sel].first.empty()){
                    ShellExecuteW(hwnd,L"open",g_pairs[sel].first.c_str(),0,0,SW_SHOW);
                    if(!g_pairs[sel].second.empty())
                        ShellExecuteW(hwnd,L"open",g_pairs[sel].second.c_str(),0,0,SW_SHOW);
                }
                LeaveCriticalSection(&g_cs);
            }
        }
        break;
    }

    case WM_RESULTS:{
        EnterCriticalSection(&g_cs);
        for(auto& r:g_new){
            wchar_t line[2048];
            if(r.match==1) swprintf(line,2048,L"✓ %s | %s | %s",r.name.c_str(),r.algo.c_str(),r.hex.c_str());
            else if(r.match==0) swprintf(line,2048,L"✗ %s | %s | %s",r.name.c_str(),r.algo.c_str(),r.hex.c_str());
            else swprintf(line,2048,L"%s | %s | %s",r.name.c_str(),r.algo.c_str(),r.hex.c_str());
            SendMessage(g_results,LB_ADDSTRING,0,(LPARAM)line);
        }
        g_new.clear();
        LeaveCriticalSection(&g_cs);
        break;
    }
    
    case WM_STATUS:{
        wchar_t* s=(wchar_t*)lp;
        SetWindowTextW(g_status,s);
        free(s);
        break;
    }
    
    case WM_PROGRESS:{
        SendMessage(g_progress,PBM_SETPOS,wp,0);
        break;
    }
    
    case WM_FINISHED:{
        EnableControls(true);
        SetWindowTextW(g_status,L"Done. Ready.");
        SendMessage(g_progress,PBM_SETPOS,0,0);
        break;
    }
    
    case WM_DESTROY:
        PostQuitMessage(0);
        break;
    
    default:
        return DefWindowProcW(hwnd,msg,wp,lp);
    }
    return 0;
}

// ================= CLI MODE =================
static int CLI(int argc, wchar_t** argv){
    if(argc<3){ wprintf(L"Usage: GpuHasher.exe -a <algo> <file>\n"); return 1; }
    int algo=-1;
    for(int i=1;i<argc-1;i++){
        if(wcscmp(argv[i],L"-a")==0 && i+1<argc){
            if(wcscmp(argv[i+1],L"md5")==0) algo=0;
            else if(wcscmp(argv[i+1],L"sha1")==0) algo=1;
            else if(wcscmp(argv[i+1],L"sha256")==0) algo=2;
            else if(wcscmp(argv[i+1],L"sha3")==0) algo=3;
        }
    }
    if(algo<0){ wprintf(L"Invalid algorithm\n"); return 1; }
    std::vector<uint8_t> dig(32);
    if(CpuHashFile(argv[argc-1],algo,dig.data())){
        for(int i=0;i<DIG[algo];i++) wprintf(L"%02x",dig[i]);
        wprintf(L"  %s  %s\n",ALGO_NAME[algo],argv[argc-1]);
        return 0;
    }
    wprintf(L"Error reading file\n");
    return 1;
}

// ================= WINMAIN =================
int WINAPI wWinMain(HINSTANCE hInst,HINSTANCE,LPWSTR cmd,int show){
    int argc; wchar_t** argv=CommandLineToArgvW(GetCommandLineW(),&argc);
    if(argc>1 && (wcscmp(argv[1],L"-a")==0 || wcscmp(argv[1],L"--algo")==0))
        return CLI(argc,argv);
    
    CoInitialize(nullptr);
    INITCOMMONCONTROLSEX icc={sizeof(icc),ICC_PROGRESS_CLASS};
    InitCommonControlsEx(&icc);
    
    WNDCLASSW wc={};
    wc.lpfnWndProc=WndProc;
    wc.hInstance=hInst;
    wc.hCursor=LoadCursor(nullptr,IDC_ARROW);
    wc.hbrBackground=(HBRUSH)CreateSolidBrush(RGB(30,30,30));
    wc.lpszClassName=L"GpuHasher";
    RegisterClassW(&wc);
    
    HWND hwnd=CreateWindowW(L"GpuHasher",L"GPU Hasher Ultra",
                            WS_OVERLAPPED|WS_CAPTION|WS_SYSMENU|WS_MINIMIZEBOX,
                            CW_USEDEFAULT,CW_USEDEFAULT,800,700,
                            nullptr,nullptr,hInst,nullptr);
    ShowWindow(hwnd,show);
    UpdateWindow(hwnd);
    
    MSG msg;
    while(GetMessage(&msg,nullptr,0,0)){
        TranslateMessage(&msg);
        DispatchMessage(&msg);
    }
    
    CoUninitialize();
    return 0;
}
