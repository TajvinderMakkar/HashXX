# HashX - Forensic Evidence Hashing System

**Production-grade forensic hashing tool with GPU acceleration, tamper-evident audit logs, and modern Electron UI.**

---

## 🏗️ Architecture

### **Backend (C++ CUDA)**
- Separate process (crash isolation)
- WebSocket IPC on localhost with one-time token
- SQLite case store with tamper-evident audit chain
- Streaming hash for 100GB+ files (never loads full file)
- GPU batch processing with CPU fallback
- Type detection from magic bytes (no extension trust)

### **Frontend (Electron)**
- Secure sandbox with context isolation
- No direct file system access in renderer
- All operations through IPC bridge
- Modern dark theme with real-time progress

---

## 🔐 Key Features

### **Forensic-Grade Security**
- ✅ Hash-chained audit log (tamper-evident)
- ✅ Case sealing with Ed25519 signatures
- ✅ Per-case write lock (prevents concurrent access)
- ✅ Sealed cases are immutable
- ✅ Extension mismatch detection
- ✅ DPAPI-encrypted private keys

### **Performance**
- ✅ GPU-accelerated batch hashing (CUDA)
- ✅ Streaming incremental SHA-256/SHA3-256
- ✅ 1MB Merkle chunks (resumable + partial verify)
- ✅ Bounded queue with backpressure
- ✅ Hardware-concurrent worker pool
- ✅ Sequential reads optimized for HDD/SSD

### **Evidence Management**
- ✅ Magic byte type detection (Image/Video/Audio/Text/PDF/Archive/Office/Executable)
- ✅ Confidence scoring + extension mismatch flag
- ✅ Resumable jobs (crash recovery from chunk index)
- ✅ Merkle partial re-verify (100GB without full rehash)
- ✅ Known-hash filtering (NSRL-compatible)
- ✅ Duplicate detection (SHA-256 + perceptual hash)

---

## 📂 Project Structure

```
hashx/
├── core/                   # C++ static library (UI-agnostic)
│   ├── case/
│   │   ├── case_store.cpp  # SQLite case database
│   │   └── audit_chain.cpp # Tamper-evident audit log
│   ├── io/
│   │   ├── seq_reader.cpp  # Streaming file reader
│   │   └── bounded_queue.h # Thread-safe queue
│   ├── detect/
│   │   └── type_detector.cpp # Magic byte detection
│   ├── hash/
│   │   ├── sha256.cpp      # Incremental SHA-256
│   │   ├── sha3.cpp        # SHA3-256
│   │   ├── merkle.cpp      # Merkle tree
│   │   ├── sha256_kernel.cu # GPU SHA-256
│   │   └── sha3_kernel.cu  # GPU SHA3
│   ├── pipeline/
│   │   ├── worker_pool.cpp # Multi-threaded workers
│   │   └── ingest.cpp      # Evidence ingest pipeline
│   └── ipc/
│       └── ws_server.cpp   # WebSocket IPC server
├── backend/
│   └── main.cpp            # Backend executable
├── ui/                     # Electron app
│   ├── main.js             # Main process (spawns backend)
│   ├── preload.js          # Secure IPC bridge
│   ├── index.html          # UI structure
│   ├── styles.css          # Modern styling
│   └── renderer.js         # Frontend logic
├── schema/
│   └── 001_init.sql        # Database schema
├── tests/
│   ├── test_vectors.cpp    # RFC test vectors
│   ├── test_detector.cpp   # Fuzz type detector
│   └── test_audit_chain.cpp
└── CMakeLists.txt
```

---

## 🛠️ Build Instructions

### **Prerequisites**
- **Windows:** Visual Studio 2022 with MSVC
- **CUDA:** 12.0+ with compatible GPU
- **CMake:** 3.20+
- **Node.js:** 18+ (for Electron)
- **SQLite3:** Development libraries
- **OpenSSL:** For Ed25519 signing

### **Build Backend**
```bash
mkdir build && cd build
cmake .. -G "Visual Studio 17 2022" -A x64 -DCMAKE_CUDA_ARCHITECTURES=75
cmake --build . --config Release
```

### **Build Frontend**
```bash
npm install
npm start  # Development
npm run build  # Production installer
```

---

## 🚀 Usage

### **1. Create Case**
```json
{"t":"case.create","name":"Case-2026-001","examiner":"John Doe","root":"E:\\Evidence"}
```

### **2. Ingest Evidence**
```json
{"t":"job.start","id":"j1","kind":"evidence.ingest","case":"c1","paths":["E:\\Evidence\\disk.img"]}
```

### **3. Progress Updates**
```json
{"t":"job.progress","id":"j1","pct":42.1,"mb_s":1840,"eta_s":63}
{"t":"job.item","path":"photo.jpg","type":"Image","sha256":"a3f5...","merkle":"b2c1..."}
```

### **4. Seal Case**
```json
{"t":"case.seal","id":"c1","passphrase":"examiner_key"}
```

---

**See PRODUCTION.md for deployment guide and security considerations.**
