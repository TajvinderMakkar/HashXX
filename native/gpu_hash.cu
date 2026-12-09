// CUDA file hasher used by the Electron app (src/hash_engine.js). Files of any
// size: each one is read in chunks and its hash state stays on the GPU between
// chunks, so no kernel runs long enough to hit the Windows GPU timeout.
//
// stdin : "<algo> <rounds> <count>" followed by <count> UTF-8 file paths
// stdout: "P <bytes>"          bytes hashed since the last report
//         "R <index> <hex>"    a file is finished ("R <index> ERR" if unreadable)
//         "END"                the request is complete
// Build : build_gpu.bat
#include <windows.h>
#include <cuda_runtime.h>
#include <cstdint>
#include <cstdio>
#include <iostream>
#include <string>
#include <vector>
#include "hash_core.h"

// A multiple of both block sizes (64 for MD5/SHA, 136 for SHA3), so only the
// last chunk of a file has a partial block
static const uint32_t CHUNK = 64 * 136 * 30;   // 255 KB
static const int SLOTS = 256;                  // files hashed side by side

struct State {
    uint32_t h[8];      // MD5 / SHA-1 / SHA-256
    uint64_t k[25];     // SHA3
    uint64_t total;     // bytes hashed so far
};

__device__ void initState(State& s, int algo)
{
    static const uint32_t md[5] = { 0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0 };
    static const uint32_t sha[8] = { 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                                     0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19 };
    for (int i = 0; i < 8; i++) s.h[i] = algo == 2 ? sha[i] : (i < 5 ? md[i] : 0);
    for (int i = 0; i < 25; i++) s.k[i] = 0;
    s.total = 0;
}

__device__ void block(State& s, int algo, const uint8_t* p)
{
    if (algo == 0) md5_block(s.h, p);
    else if (algo == 1) sha1_block(s.h, p);
    else if (algo == 2) sha256_block(s.h, p);
    else {
        for (int j = 0; j < 17; j++) {
            uint64_t v = 0;
            for (int k = 7; k >= 0; k--) v = (v << 8) | p[j * 8 + k];
            s.k[j] ^= v;
        }
        keccak_f(s.k);
    }
}

// Same, for blocks inside the chunk buffer: those are 8-byte aligned, so they
// can be read a word at a time (much faster than byte by byte on a GPU)
__device__ void blockAligned(State& s, int algo, const uint8_t* p)
{
    if (algo == 3) {
        const uint64_t* q = (const uint64_t*)p;
        #pragma unroll
        for (int j = 0; j < 17; j++) s.k[j] ^= q[j];
        keccak_f(s.k);
        return;
    }
    const uint32_t* q = (const uint32_t*)p;
    uint32_t w[16];
    #pragma unroll
    for (int i = 0; i < 16; i++) w[i] = algo == 0 ? q[i] : __byte_perm(q[i], 0, 0x0123);
    if (algo == 0) md5_words(s.h, w);
    else if (algo == 1) sha1_words(s.h, w);
    else sha256_words(s.h, w);
}

// Pad the last partial block and write the digest
__device__ void finish(State& s, int algo, const uint8_t* rest, uint32_t length, uint8_t* digest)
{
    uint8_t tail[136];
    for (int i = 0; i < 136; i++) tail[i] = i < (int)length ? rest[i] : 0;

    if (algo == 3) {
        tail[length] = 0x06;
        tail[135] |= 0x80;
        block(s, algo, tail);
        for (int j = 0; j < 4; j++)
            for (int k = 0; k < 8; k++) digest[j * 8 + k] = (uint8_t)(s.k[j] >> (8 * k));
        return;
    }

    tail[length] = 0x80;
    if (length + 1 > 56) {          // no room for the length: use one more block
        block(s, algo, tail);
        for (int i = 0; i < 64; i++) tail[i] = 0;
    }
    uint64_t bits = s.total * 8;
    for (int i = 0; i < 8; i++)
        tail[algo == 0 ? 56 + i : 63 - i] = (uint8_t)(bits >> (8 * i));
    block(s, algo, tail);

    const int words = algo == 0 ? 4 : algo == 1 ? 5 : 8;
    for (int j = 0; j < words; j++)
        for (int k = 0; k < 4; k++)
            digest[j * 4 + k] = (uint8_t)(s.h[j] >> (algo == 0 ? 8 * k : 24 - 8 * k));
}

// One thread handles one slot. A chunk shorter than CHUNK is the end of the file;
// then the digest is written as hex, with extra rounds re-hashing that text.
__global__ void chunkKernel(State* states, const uint8_t* buf, const int* slots, const uint32_t* lens,
                            const uint8_t* fresh, int n, int algo, int rounds, char* out)
{
    int t = blockIdx.x * blockDim.x + threadIdx.x;
    if (t >= n) return;
    const int slot = slots[t];
    const uint8_t* data = buf + (size_t)slot * CHUNK;
    const uint32_t length = lens[slot];
    const uint32_t size = algo == 3 ? 136 : 64;

    State s;
    if (fresh[slot]) initState(s, algo);
    else s = states[slot];

    const uint32_t full = length / size * size;
    for (uint32_t o = 0; o < full; o += size) blockAligned(s, algo, data + o);
    s.total += length;

    if (length == CHUNK) {
        states[slot] = s;
        return;
    }

    const int digest = algo == 0 ? 16 : algo == 1 ? 20 : 32;
    uint8_t d[32], hex[64];
    finish(s, algo, data + full, length - full, d);
    for (int r = 0; ; r++) {
        for (int k = 0; k < digest; k++) {
            int hi = d[k] >> 4, lo = d[k] & 15;
            hex[k * 2] = (uint8_t)(hi < 10 ? '0' + hi : 'a' + hi - 10);
            hex[k * 2 + 1] = (uint8_t)(lo < 10 ? '0' + lo : 'a' + lo - 10);
        }
        if (r + 1 >= rounds) break;
        if (algo == 0) dev_md5(hex, digest * 2, d);
        else if (algo == 1) dev_sha1(hex, digest * 2, d);
        else if (algo == 2) dev_sha256(hex, digest * 2, d);
        else dev_sha3(hex, digest * 2, d);
    }
    for (int k = 0; k < 65; k++) out[(size_t)slot * 65 + k] = k < digest * 2 ? (char)hex[k] : 0;
}

static FILE* openFile(const std::string& utf8)
{
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, nullptr, 0);
    std::wstring path(n, 0);
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, &path[0], n);
    return _wfopen(path.c_str(), L"rb");
}

#define CHECK(call) do { cudaError_t e = (call); if (e != cudaSuccess) { \
    fprintf(stderr, "CUDA: %s\n", cudaGetErrorString(e)); return 2; } } while (0)

int main()
{
    std::ios::sync_with_stdio(false);

    std::vector<uint8_t> buf((size_t)SLOTS * CHUNK);
    std::vector<char> out((size_t)SLOTS * 65);
    State* dStates; uint8_t* dBuf; int* dSlots; uint32_t* dLens; uint8_t* dFresh; char* dOut;
    CHECK(cudaMalloc(&dStates, SLOTS * sizeof(State)));
    CHECK(cudaMalloc(&dBuf, buf.size()));
    CHECK(cudaMalloc(&dSlots, SLOTS * sizeof(int)));
    CHECK(cudaMalloc(&dLens, SLOTS * sizeof(uint32_t)));
    CHECK(cudaMalloc(&dFresh, SLOTS));
    CHECK(cudaMalloc(&dOut, out.size()));

    std::string algoName, line;
    int rounds, count;

    while (std::cin >> algoName >> rounds >> count) {
        std::getline(std::cin, line); // rest of the header line
        int algo = algoName == "md5" ? 0 : algoName == "sha1" ? 1 : algoName == "sha256" ? 2 : 3;
        std::vector<std::string> paths(count);
        for (int i = 0; i < count; i++)
            if (!std::getline(std::cin, paths[i])) return 1;

        FILE* files[SLOTS] = {};
        int index[SLOTS] = {};
        int next = 0;

        while (true) {
            int slots[SLOTS], n = 0;
            uint32_t lens[SLOTS] = {};
            uint8_t fresh[SLOTS] = {};
            uint64_t bytes = 0;

            // Fill every slot with the next chunk of its file; free slots take a new file
            for (int s = 0; s < SLOTS; s++) {
                while (!files[s] && next < count) {
                    files[s] = openFile(paths[next]);
                    if (files[s]) { index[s] = next; fresh[s] = 1; }
                    else std::cout << "R " << next << " ERR\n";
                    next++;
                }
                if (!files[s]) continue;
                size_t got = fread(&buf[(size_t)s * CHUNK], 1, CHUNK, files[s]);
                if (ferror(files[s])) {
                    std::cout << "R " << index[s] << " ERR\n";
                    fclose(files[s]);
                    files[s] = nullptr;
                    continue;
                }
                lens[s] = (uint32_t)got;
                bytes += got;
                slots[n++] = s;
                if (got) CHECK(cudaMemcpy(dBuf + (size_t)s * CHUNK, &buf[(size_t)s * CHUNK], got, cudaMemcpyHostToDevice));
            }
            if (n == 0) {
                if (next >= count) break;
                continue;
            }

            CHECK(cudaMemcpy(dSlots, slots, n * sizeof(int), cudaMemcpyHostToDevice));
            CHECK(cudaMemcpy(dLens, lens, sizeof(lens), cudaMemcpyHostToDevice));
            CHECK(cudaMemcpy(dFresh, fresh, sizeof(fresh), cudaMemcpyHostToDevice));

            // 32 threads per block keeps the per-thread stack use modest
            chunkKernel<<<(n + 31) / 32, 32>>>(dStates, dBuf, dSlots, dLens, dFresh, n, algo, rounds, dOut);
            CHECK(cudaGetLastError());
            CHECK(cudaDeviceSynchronize());
            CHECK(cudaMemcpy(out.data(), dOut, out.size(), cudaMemcpyDeviceToHost));

            std::cout << "P " << bytes << "\n";
            for (int t = 0; t < n; t++) {
                int s = slots[t];
                if (lens[s] == CHUNK) continue;
                std::cout << "R " << index[s] << " " << &out[(size_t)s * 65] << "\n";
                fclose(files[s]);
                files[s] = nullptr;
            }
            std::cout.flush();
        }
        std::cout << "END\n";
        std::cout.flush();
    }
    return 0;
}
