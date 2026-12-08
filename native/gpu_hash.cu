// CUDA batch file hasher used by the Electron app (src/hash_engine.js).
// stdin : "<algo> <rounds> <count>" followed by <count> UTF-8 file paths
// stdout: one line per file, "OK <hex>" or "ERR"
// Build : build_gpu.bat
#include <windows.h>
#include <cuda_runtime.h>
#include <cstdint>
#include <cstdio>
#include <iostream>
#include <string>
#include <vector>
#include "hash_core.h"

static const uint64_t MAX_FILE = 4ull * 1024 * 1024; // longer kernels risk the Windows GPU timeout

// Writes the digest as hex text. Extra rounds re-hash that text, like the CPU path.
__global__ void fileHashKernel(const uint8_t* buf, const uint64_t* offs, const uint32_t* lens,
                               int n, int algo, int rounds, char* out)
{
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    const int digest = algo == 0 ? 16 : algo == 1 ? 20 : 32;
    uint8_t d[32], hex[64];
    const uint8_t* message = buf + offs[i];
    uint32_t length = lens[i];
    for (int r = 0; r < rounds; r++) {
        if (algo == 0) dev_md5(message, length, d);
        else if (algo == 1) dev_sha1(message, length, d);
        else if (algo == 2) dev_sha256(message, length, d);
        else dev_sha3(message, length, d);
        for (int k = 0; k < digest; k++) {
            int hi = d[k] >> 4, lo = d[k] & 15;
            hex[k * 2] = (uint8_t)(hi < 10 ? '0' + hi : 'a' + hi - 10);
            hex[k * 2 + 1] = (uint8_t)(lo < 10 ? '0' + lo : 'a' + lo - 10);
        }
        message = hex;
        length = digest * 2;
    }
    for (int k = 0; k < 65; k++) out[(size_t)i * 65 + k] = k < digest * 2 ? (char)hex[k] : 0;
}

static bool readFile(const std::string& utf8, std::vector<uint8_t>& buf, uint32_t& length)
{
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, nullptr, 0);
    std::wstring path(n, 0);
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, &path[0], n);
    FILE* f = _wfopen(path.c_str(), L"rb");
    if (!f) return false;
    _fseeki64(f, 0, SEEK_END);
    long long size = _ftelli64(f);
    _fseeki64(f, 0, SEEK_SET);
    bool ok = size >= 0 && (uint64_t)size <= MAX_FILE;
    if (ok) {
        size_t start = buf.size();
        buf.resize(start + (size_t)size);
        ok = size == 0 || fread(buf.data() + start, 1, (size_t)size, f) == (size_t)size;
        if (!ok) buf.resize(start);
        length = (uint32_t)size;
    }
    fclose(f);
    return ok;
}

#define CHECK(call) do { cudaError_t e = (call); if (e != cudaSuccess) { \
    fprintf(stderr, "CUDA: %s\n", cudaGetErrorString(e)); return 2; } } while (0)

int main()
{
    std::ios::sync_with_stdio(false);
    std::string algoName, path;
    int rounds, count;

    while (std::cin >> algoName >> rounds >> count) {
        std::getline(std::cin, path); // rest of the header line
        int algo = algoName == "md5" ? 0 : algoName == "sha1" ? 1 : algoName == "sha256" ? 2 : 3;

        std::vector<uint8_t> buf;
        std::vector<uint64_t> offs(count);
        std::vector<uint32_t> lens(count, 0);
        std::vector<bool> ok(count);
        for (int i = 0; i < count; i++) {
            if (!std::getline(std::cin, path)) return 1;
            offs[i] = buf.size();
            ok[i] = readFile(path, buf, lens[i]);
        }

        std::vector<char> out((size_t)count * 65);
        uint8_t* dBuf; uint64_t* dOffs; uint32_t* dLens; char* dOut;
        CHECK(cudaMalloc(&dBuf, buf.size() + 1));
        CHECK(cudaMalloc(&dOffs, count * sizeof(uint64_t)));
        CHECK(cudaMalloc(&dLens, count * sizeof(uint32_t)));
        CHECK(cudaMalloc(&dOut, out.size()));
        if (!buf.empty()) CHECK(cudaMemcpy(dBuf, buf.data(), buf.size(), cudaMemcpyHostToDevice));
        CHECK(cudaMemcpy(dOffs, offs.data(), count * sizeof(uint64_t), cudaMemcpyHostToDevice));
        CHECK(cudaMemcpy(dLens, lens.data(), count * sizeof(uint32_t), cudaMemcpyHostToDevice));

        // 32 threads per block keeps the per-thread stack use modest
        fileHashKernel<<<(count + 31) / 32, 32>>>(dBuf, dOffs, dLens, count, algo, rounds, dOut);
        CHECK(cudaGetLastError());
        CHECK(cudaDeviceSynchronize());
        CHECK(cudaMemcpy(out.data(), dOut, out.size(), cudaMemcpyDeviceToHost));
        cudaFree(dBuf); cudaFree(dOffs); cudaFree(dLens); cudaFree(dOut);

        for (int i = 0; i < count; i++) {
            if (ok[i]) std::cout << "OK " << &out[(size_t)i * 65] << "\n";
            else std::cout << "ERR\n";
        }
        std::cout.flush();
    }
    return 0;
}
