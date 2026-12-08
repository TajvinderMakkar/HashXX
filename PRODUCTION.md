# Production Deployment Guide

## 🔒 Security Checklist

### **1. Code Signing (CRITICAL)**
- ✅ Obtain EV certificate (Extended Validation)
- ✅ Sign both `hashx_backend.exe` and Electron app
- ✅ SmartScreen bypass requires EV (not standard cert)
- ✅ Timestamp signing for long-term validity

```bash
signtool sign /f cert.pfx /p password /t http://timestamp.digicert.com hashx_backend.exe
```

### **2. Installer**
Use **Inno Setup** or **WiX Toolset**:
- Admin privileges required (write to Program Files)
- Install Visual C++ Redistributable
- Install CUDA runtime libraries
- Create Start Menu shortcuts
- Register uninstaller

### **3. Backend Crash Recovery**
```cpp
// Auto-restart backend on crash
if (!backend_process.isRunning()) {
    logError("Backend crashed, restarting...");
    backend_process.start();
    reconnectWebSocket();
    resumeLastJob();
}
```

### **4. Schema Migrations**
Test every build:
```cpp
bool migrateSchema(int from_version, int to_version) {
    if (from_version == 1 && to_version == 2) {
        exec("ALTER TABLE evidence ADD COLUMN phash TEXT");
    }
    return true;
}
```

---

## 📊 Performance Tuning

### **100GB File Strategy**
- **Small files (<10MB):** GPU batch (256 files at once)
- **Medium files (10MB-1GB):** CPU SIMD with 4 threads
- **Large files (>1GB):** Streaming sequential, 4MB chunks

### **GPU vs CPU Decision**
```cpp
bool useGPU(const FileList& files) {
    if (!gpuAvailable()) return false;
    if (files.size() < 10) return false;  // Not worth launch overhead
    if (totalSize < 100MB) return false;  // Too small
    return true;
}
```

### **Backpressure**
```cpp
BoundedQueue<FileTask> queue(64);  // Cap at 64 items
// If reader produces faster than workers, blocks here
queue.push(task);  // Waits until space available
```

---

## 🧪 Testing Requirements

### **RFC Test Vectors**
```cpp
// SHA-256 FIPS 180-4
assert(sha256("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

// SHA3-256 NIST
assert(sha3_256("abc") == "3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532");
```

### **Extension Mismatch Detection**
```cpp
// photo.jpg actually contains PE executable
DetectionResult r = TypeDetector::detect(head, 4096, L".jpg");
assert(r.type == FileType::Executable);
assert(r.ext_mismatch == true);
```

### **Audit Chain Integrity**
```cpp
// Tamper a single entry
db.exec("UPDATE audit SET action='TAMPERED' WHERE seq=5");
bool ok = audit_chain.verify("case1", &tampered_seq);
assert(!ok && tampered_seq == 5);
```

---

## 🎯 Forensic Best Practices

### **1. Write Blocker**
Detect if source is write-protected:
```cpp
bool isWriteProtected(const wchar_t* drive) {
    DWORD flags;
    GetVolumeInformation(drive, nullptr, 0, nullptr, nullptr, &flags, nullptr, 0);
    return flags & FILE_READ_ONLY_VOLUME;
}
```

### **2. Chain of Custody**
Every action logged:
```cpp
audit_chain.append("case1", "John Doe", "evidence.ingest", 
                   "Added file: photo.jpg, SHA256: a3f5...");
```

### **3. Case Sealing**
Once sealed, immutable:
```cpp
bool addEvidence(const std::string& case_id, const Evidence& e) {
    auto c = store.getCase(case_id);
    if (c->status == "sealed") {
        return false;  // Cannot modify sealed case
    }
    return store.insertEvidence(e);
}
```

---

## 📋 License Management

### **Offline License**
```cpp
struct License {
    std::string customer;
    std::string expires_utc;
    int max_cases;
    std::vector<uint8_t> signature;  // Ed25519
};

bool verifyLicense(const License& lic) {
    std::string msg = lic.customer + lic.expires_utc + std::to_string(lic.max_cases);
    return ed25519_verify(PUBLIC_KEY, msg, lic.signature);
}
```

### **Hardware Fingerprint**
Bind license to machine:
```cpp
std::string getMachineId() {
    // CPU ID + Motherboard serial + MAC address
    return sha256(cpuid + mobo_serial + mac);
}
```

---

## 🚨 Error Handling

### **GPU Blacklist**
```cpp
std::set<int> blacklisted_devices;

void onCudaError(int device) {
    blacklisted_devices.insert(device);
    audit_chain.append(case_id, "SYSTEM", "gpu.fallback", 
                      "Device " + std::to_string(device) + " blacklisted");
    // Switch remaining work to CPU
}
```

### **TDR Prevention**
```cpp
// Windows Timeout Detection & Recovery
// Kernels must complete < 500ms
const int MAX_BATCH = 512;  // Tune to stay under 500ms
if (batch.size() > MAX_BATCH) {
    // Split into smaller batches
}
```

---

## 📞 Support & Training

### **Examiner Training**
- Day 1: Architecture, case creation, evidence ingest
- Day 2: Type detection, extension mismatch, known-hash filtering
- Day 3: Audit chain verification, case sealing, court reports
- Day 4: Advanced: Merkle partial verify, resume failed jobs

### **Court Admissibility**
Include in report:
- Software version + build date
- Examiner name + certification
- Hash algorithm (SHA-256 FIPS 180-4)
- Full audit log with timestamps
- Signature verification result
- Known-hash matches (NSRL)

---

## 🔧 Maintenance

### **Database Backup**
```bash
# Automatic backup before sealing
cp case_12345.db case_12345.db.backup
```

### **Log Rotation**
```cpp
// Keep last 30 days
if (log_age > 30 * 24 * 3600) {
    archive(log_file);
}
```

---

**For technical support, contact: forensics@hashx.com**
