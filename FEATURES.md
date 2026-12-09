# Features and limits

Everything listed here is implemented. The limits are what the current code does or what has not been tested.

## Files and interface

| Feature | Limits |
|---|---|
| Upload files or folders, with drag and drop and sub-folders | Very large file counts have not been tested in the interface |
| Folder browser with checkboxes and breadcrumbs | 500 rows per page |
| File type detection from content | Known signatures only |
| CPU / iGPU / dGPU detection and engine choice | Auto uses the CPU |
| Progress bar and Cancel | |
| Results list and Save CSV | 200 rows per page on screen; CSV has all rows |

## Basic hashing

| Operation | Limits |
|---|---|
| MD5, SHA-1, SHA-256, SHA3-256 | Files are streamed, so there is no size limit in the design. A 100 GiB file was tested (see below) |
| All Algorithms (one read of each file) | Same as above |
| Choose Algorithms: tick any mix of MD5, SHA-1, SHA-256, SHA3-256, with 1, 100 or 1000 rounds | Works on any file, folder, photo or video (it hashes the file's bytes). Same limits as above |

In Electron, SHA-256 runs at about 290 to 385 MB/s, MD5 at about 600 MB/s and SHA3-256 at about 64 MB/s on the test PC. MD5 and SHA-1 are not safe against deliberate tampering.

### 100 GiB test

One file of exactly 100 GiB (107,374,182,400 bytes) was hashed, and every result matched hashes made independently with Python.

| Engine | Algorithms | Time | Memory |
|---|---|---|---|
| CPU | MD5, SHA-1, SHA-256, SHA3-256 together | 30 min 26 s (SHA3 is the slow one) | 133 MB |
| GPU (NVIDIA) | SHA-256 | 56 min (about 30 MB/s) | 40 MB |

With several algorithms, each runs on its own thread, so the slowest one sets the time. SHA-256 alone on the CPU takes a few minutes for 100 GiB. The GPU was tested on 100 GiB with SHA-256 only. Other algorithms on the GPU give correct hashes on smaller files, but a 100 GiB run was not done. Times depend on the disk (this test used a USB SSD).

## Advanced hashing

| Operation | Limits |
|---|---|
| 100 Rounds / 1000 Rounds (SHA-256) | Re-hashes the hex result. Not suitable for storing passwords, even though the card says "Password-strength hashing" |
| HMAC with salt/key (SHA-256, SHA-1, MD5, SHA3-256) | CPU only. The key is not saved |
| Merkle Tree | Stops if any file cannot be read. Screen shows 100 entries per level |

Merkle format: leaf = `SHA256(0x00 | path | 0x00 | file hash)`, node = `SHA256(0x01 | left | right)`. An odd node moves up unchanged.

## Images

| Operation | Limits |
|---|---|
| Pixel Data Hash (SHA-256 of width, height and RGBA pixels) | Image size is limited by the GPU's maximum texture size. No SVG. GIF uses the first frame |
| Perceptual Hash | Similar pairs are searched in the first 2000 images only; similar means at most 10 of 64 bits differ. Cropped or rotated copies may be missed |
| Extract Metadata (EXIF) | EXIF from JPEG and PNG only, read from the first 4 MB |
| Find Duplicates | Same pixels, or perceptual hashes within 5 bits. A match is a likely duplicate, not proof |

## Videos

| Operation | Limits |
|---|---|
| Hash 5 Frames | Only formats the built-in browser engine can decode; AVI, WMV and FLV may fail. 30 second timeout per step. Hashes may differ between PCs or versions |
| Hash All Frames | Needs FFmpeg. Screen shows the first 5; CSV has all |
| Video Metadata | Needs FFmpeg / FFprobe |
| Video Fingerprint (16 frames) | Approximate match only |

## Documents

Supported: PDF, DOCX, XLSX, PPTX, ODT, ODS, ODP, RTF (basic) and plain text.

| Operation | Limits |
|---|---|
| Extract Text | Documents up to 200 MB, each XML part up to 100 MB. No old `.doc` / `.xls` / `.ppt`, no OCR for scanned pages, no password-protected files. Preview shows 100,000 characters; the full text can be saved |
| Document Metadata | Only what the file itself stores |
| Hash Per Page | Hashes the page text only, so image or layout changes are not seen. Word pages come from stored page breaks. For Excel, one sheet is one page |

## Archives

| Operation | Limits |
|---|---|
| List Contents | ZIP is read by the app; TAR, GZ, 7z and others use Windows `tar.exe` |
| Hash Each File | Non-ZIP archives are first extracted to a temporary folder |
| Verify Integrity | ZIP entries are checked with CRC |

No password-protected ZIPs or unusual ZIP compression methods. RAR, BZ2 and XZ have not been tested.

## Analysis

| Operation | Limits |
|---|---|
| Compare Files (byte by byte) | Needs 2 or more files; each is compared with the first one selected |
| Duplicate Detection (size, then SHA-256) | Exact duplicates only |
| File Signature (magic bytes, about 27 formats) | Unknown formats are not identified |
| Entropy (0 to 8) | An indication only; high entropy can mean compression or encryption |

## Export and reports

| Operation | Limits |
|---|---|
| Export JSON (SHA-256, MD5, Merkle root) | |
| Generate Report (PDF or HTML) | |
| Audit Chain (save and verify) | Shows that something changed, but does not prevent it: anyone who can edit the file can rebuild the whole chain. Folder names must match when verifying |

## GPU hashing

- NVIDIA only, built with `build_gpu.bat`. Tested only on an RTX 2050. Intel and AMD GPUs are detected but not used for hashing.
- Used for normal and multi-round hashing. Works with files of any size.
- A single file is hashed by one GPU thread, so one big file is slow (about 30 to 35 MB/s). Many files at once is where the GPU helps. It is not always faster:

| Test | CPU | GPU |
|---|---|---|
| One 200 MB file | 0.2 s | 8 s |
| 128 files of 4 MB | 0.2 s | 1.6 s |
| 3000 small files, 1000 rounds | 1.5 s | 0.45 s |

These are single measurements on one PC. The first GPU run on new files once took 17 s.

## Overall limits

- Not production-ready.
- Electron 28 is old and has known security advisories.
- No installer, code signing or app icon. `npm run build` has not been tested.
- No automated tests in the repository.
- Tested on Windows 11 only.
