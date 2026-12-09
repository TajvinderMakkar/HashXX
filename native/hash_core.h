// MD5 / SHA-1 / SHA-256 / SHA3-256, copied from main.cu (with its MD5_K[24] typo fixed)
#pragma once
#ifdef __CUDA_ARCH__
#define TABLE __constant__
#else
#define TABLE static const
#endif

// ================= HASH CONSTANTS =================
TABLE uint32_t MD5_K[64] = {
0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,
0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,
0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,
0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,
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
// m: the 16 little-endian words of one block
__host__ __device__ void md5_words(uint32_t st[4], const uint32_t m[16]){
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3];
    #pragma unroll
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

__host__ __device__ void md5_block(uint32_t st[4], const uint8_t* p){
    uint32_t m[16];
    for(int i=0;i<16;i++) m[i]=p[i*4]|(p[i*4+1]<<8)|(p[i*4+2]<<16)|((uint32_t)p[i*4+3]<<24);
    md5_words(st,m);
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
// in: the 16 big-endian words of one block
__host__ __device__ void sha1_words(uint32_t st[5], const uint32_t in[16]){
    uint32_t w[80];
    #pragma unroll
    for(int i=0;i<16;i++) w[i]=in[i];
    #pragma unroll
    for(int i=16;i<80;i++){ uint32_t x=w[i-3]^w[i-8]^w[i-14]^w[i-16]; w[i]=rotl32(x,1); }
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3],e=st[4];
    #pragma unroll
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

__host__ __device__ void sha1_block(uint32_t st[5], const uint8_t* p){
    uint32_t w[16];
    for(int i=0;i<16;i++)
        w[i]=((uint32_t)p[i*4]<<24)|((uint32_t)p[i*4+1]<<16)|((uint32_t)p[i*4+2]<<8)|p[i*4+3];
    sha1_words(st,w);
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
// in: the 16 big-endian words of one block
__host__ __device__ void sha256_words(uint32_t st[8], const uint32_t in[16]){
    uint32_t w[64];
    #pragma unroll
    for(int i=0;i<16;i++) w[i]=in[i];
    #pragma unroll
    for(int i=16;i<64;i++){
        uint32_t s0=rotr32(w[i-15],7)^rotr32(w[i-15],18)^(w[i-15]>>3);
        uint32_t s1=rotr32(w[i-2],17)^rotr32(w[i-2],19)^(w[i-2]>>10);
        w[i]=w[i-16]+s0+w[i-7]+s1;
    }
    uint32_t a=st[0],b=st[1],c=st[2],d=st[3],e=st[4],f=st[5],g=st[6],h=st[7];
    #pragma unroll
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

__host__ __device__ void sha256_block(uint32_t st[8], const uint8_t* p){
    uint32_t w[16];
    for(int i=0;i<16;i++)
        w[i]=((uint32_t)p[i*4]<<24)|((uint32_t)p[i*4+1]<<16)|((uint32_t)p[i*4+2]<<8)|p[i*4+3];
    sha256_words(st,w);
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
        #pragma unroll
        for(int x=0;x<5;x++) C[x]=st[x]^st[x+5]^st[x+10]^st[x+15]^st[x+20];
        #pragma unroll
        for(int x=0;x<5;x++){
            uint64_t d=C[(x+4)%5]^rotl64(C[(x+1)%5],1);
            #pragma unroll
            for(int y=0;y<25;y+=5) st[x+y]^=d;
        }
        #pragma unroll
        for(int x=0;x<5;x++)
        #pragma unroll
        for(int y=0;y<5;y++){
            int idx=x+5*y;
            B[y+5*((2*x+3*y)%5)]=rotl64(st[idx],KECCAK_RHO[idx]);
        }
        #pragma unroll
        for(int x=0;x<5;x++)
        #pragma unroll
        for(int y=0;y<5;y++)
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
