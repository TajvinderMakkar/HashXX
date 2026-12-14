# HashXX

HashXX is a desktop app for hashing, verifying, comparing and inspecting files, built with Electron. It works offline: files are processed on your own computer.

- 9 hash algorithms: MD5, SHA-1, SHA-256, SHA-384, SHA-512, SHA3-256, BLAKE3, CRC32, xxHash32
- Verify checksum: paste a hash or load a SHA256SUMS-style file and get MATCH / MISMATCH per file
- 32 operations for general files, images, videos, documents and archives
- Upload files or whole folders (including sub-folders), search and filter them, and tick exactly what to hash
- Quick hash panel, light and dark theme, keyboard shortcuts, and a text/password hash window
- File types are detected from file content, not only the extension
- Large files are streamed in chunks, with several worker threads (a 100 GiB file was hashed on CPU and GPU, see FEATURES.md)
- Runs fast on the CPU alone. The GPU is an optional extra: it shows the CPU, integrated GPU and dedicated GPU in the PC, and offers CUDA hashing on NVIDIA for MD5, SHA-1, SHA-256 and SHA3-256
- Results can be saved as CSV, JSON, PDF or HTML

The full list of features and their limits is in [FEATURES.md](FEATURES.md).

## Requirements

| Needed for | Software |
|---|---|
| Running the app | Windows 11 (the only version tested), Node.js with npm |
| NVIDIA GPU hashing (optional) | NVIDIA GPU, CUDA Toolkit, Visual Studio with C++ tools |
| "Hash All Frames" and "Video Metadata" (optional) | FFmpeg and FFprobe on `PATH` |

## Run

Install the dependencies (first time only):

```powershell
npm install
```

Start the app:

```powershell
npm start
```

Start with developer tools open:

```powershell
npm run dev
```

## GPU support (optional)

Build the CUDA helper, `native/gpu_hash.exe`:

```powershell
.\build_gpu.bat
```

Without it the app hashes on the CPU. "Auto" also uses the CPU, which is faster for most work, especially large files. The GPU only supports MD5, SHA-1, SHA-256 and SHA3-256; any job that includes another algorithm runs on the CPU.

## How to use

1. Pick an engine (Auto, CPU or GPU).
2. Choose files or a folder, or drag and drop them.
3. Tick the files and folders you want.
4. Press "Hash", "PDF report", "File details" or "Verify a hash" (other tools are under "More tools"). Settings holds all choices. Click an operation. To check a download, use "Verify" and paste the published hash.
5. View the results and save them if needed.

## Project layout

| Path | Contents |
|---|---|
| `src/main.js`, `src/preload.js` | Electron 45 main process and the safe bridge to the UI |
| `src/index.html`, `src/styles.css`, `src/ui.js` | Interface, theme, shortcuts, toasts |
| `src/renderer.js`, `src/renderer_smart.js` | Upload, file browser, operations and results |
| `src/features.js`, `src/media_hash.js` | HMAC, Merkle, duplicates, reports, audit chain, image and video hashing |
| `src/hash_engine.js`, `src/hash_worker.js`, `src/hashers.js`, `src/extra_hashers.js` | Streaming CPU and GPU hashing |
| `src/tools.js`, `src/zip.js`, `src/docs.js`, `src/media_meta.js` | Analysis, archives, documents and metadata |
| `src/backend.js`, `src/detect.js`, `src/report.js` | Hardware detection, file type detection, PDF/HTML reports |
| `native/gpu_hash.cu`, `native/hash_core.h` | CUDA (C++) hashing helper |

Most of the app is JavaScript. C++ is used only for the GPU helper in `native/`.

`main.cu`, `backend/`, `core/`, `schema/`, `CMakeLists.txt`, `BUILD.bat` and `build_backend.bat` are from an earlier C++ prototype. The app does not use them.

`demo-files/` holds local sample files and is not committed to git.

## Status

This is a working prototype, not a production release. See "Overall limits" in [FEATURES.md](FEATURES.md).
