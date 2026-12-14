# Features and limits

Everything listed here is implemented. The limits are what the current code does or what has not been tested.

## Files and interface

| Feature | Limits |
|---|---|
| Upload files or folders: browse buttons, or drop them anywhere in the window (sub-folders included) | The list opens at once; file contents are checked in the background (with a progress note). 20,000 files were tested: list, hashing in 5 s, CSV. Reading a very large folder can still take a while, because the system has to list every file (slower right after the files were first created or copied) |
| Folder browser with checkboxes, breadcrumbs, search box and type filters (Images, Videos, Docs, Archives) | 500 rows per page |
| Hashing Algorithm panel: click algorithm names, press Hash | Rounds are set in Settings |
| Actions grouped in tabs (Hash, Images, Videos, Docs, Archives, Analyze, Export) | Tabs for images, videos, docs and archives appear only when such files are selected |
| Text hash window: hash a text or password, with rounds and HMAC | Text only, not files |
| Light and dark theme, saved between runs | |
| Keyboard shortcuts: Ctrl+O, Ctrl+Shift+O, Ctrl+A, /, Ctrl+Enter, Esc, ? | |
| Toast messages instead of pop-up dialogs | |
| File type detection from content | Known signatures only |
| CPU / iGPU / dGPU detection and engine choice | Auto uses the CPU |
| Progress bar with speed and time left, and Cancel | The time left is an estimate |
| Results list with filter box, Copy, Copy all and Save CSV | 200 rows per page on screen; CSV has all rows. The CSV is named after the uploaded folder (or the file), for example `Photos.csv` |

## Simple screen, report and file details

| Feature | Limits |
|---|---|
| Main screen: Hashing Algorithm, Hash, PDF report, File details, Verify a hash; everything else under More tools | |
| Settings: algorithms (default SHA-256, SHA-512, MD5), rounds, report options, engine, theme, MAC address | |
| Full metadata button (in File details): every EXIF tag, all FFprobe stream and format fields, PDF XMP, Office properties, ZIP contents, program version info | Not a replacement for ExifTool: camera maker notes are not decoded. Up to 1000 lines per file |
| File details: dates, size, real format, GPS, camera, author, software, video and audio data, DAV channel and time, WhatsApp chat counts and participants, log times, download address | Only what the file or the disk stores. It can be edited or missing. Video and audio details need FFmpeg. "Created on this disk" changes when a file is copied |
| PDF / HTML report with watermark, MAC address instead of user name, only the chosen algorithms, sizes over 9999 bytes shown in KB / MB | The MAC address is of the PC making the report, not of the file's creator, and a MAC address can be faked |
| Folder master hash (Merkle root) in reports and JSON | Off until allowed in Settings |
| Report ID `HashXX-YY-MMMM-MACMACMA-DDHHMMSS` (year, month in binary, first 8 of the MAC, day and time) | Two reports made in the same second on one PC get the same ID |
| Report hash: a `.sha256` file is written next to each PDF, HTML and CSV report | |
| Every "Save CSV" carries the report ID, date, MAC address and report hash above the data, and can be traced | |
| Trace report: says whether a saved report is genuine or changed, who made it and when | The list is kept on the PC that made the report. On another PC only the ID can be read, and the content is not verified. It is not a digital signature |

Test results for 90 sample files are in [TEST_RESULTS.md](TEST_RESULTS.md).

## Basic hashing

| Operation | Limits |
|---|---|
| MD5, SHA-1, SHA-256, SHA-384, SHA-512, SHA3-256, BLAKE3, CRC32, xxHash32 | Files are streamed, so there is no size limit in the design. A 100 GiB file was tested with MD5, SHA-1, SHA-256 and SHA3-256 (see below); the newer algorithms were tested on small and medium files only |
| Verify checksum: paste a hash or a checksum list (GNU `hash  name`, `hash *name`, BSD `SHA256 (name) = hash`) or load a checksum file; shows MATCH, MISMATCH or "not selected" per file | The algorithm is guessed from the hash length. 64 characters could be SHA-256, SHA3-256 or BLAKE3, so all three are tried; 8 characters tries CRC32 and xxHash32. Files are matched by name only (the folder part is ignored). It does not download or look up hashes |
| BLAKE3, CRC32, xxHash32 | BLAKE3 and xxHash32 are our own JavaScript code (BLAKE3 was checked against the official test vectors, xxHash32 against known values; both are slower than native C builds). Only xxHash32 is included, not xxHash64 or XXH3. These three, and SHA-384/512, run on the CPU only |
| All Algorithms (one read of each file) | Same as above |
| Choose Algorithms: tick any mix of the nine algorithms, with 1, 100 or 1000 rounds | Works on any file, folder, photo or video (it hashes the file's bytes). Same limits as above |

In Electron, SHA-256 runs at about 290 to 385 MB/s, MD5 at about 600 MB/s and SHA3-256 at about 64 MB/s on the test PC. MD5 and SHA-1 are not safe against deliberate tampering.

### 100 GiB test

One file of exactly 100 GiB (107,374,182,400 bytes) was hashed, and every result matched hashes made independently with Python. This was measured before the move to Electron 45; the hashing code did not change.

| Engine | Algorithms | Time | Memory |
|---|---|---|---|
| CPU | MD5, SHA-1, SHA-256, SHA3-256 together | 30 min 26 s (SHA3 is the slow one) | 133 MB |
| GPU (NVIDIA) | SHA-256 | 56 min (about 30 MB/s) | 40 MB |

With several algorithms, each runs on its own thread, so the slowest one sets the time. SHA-256 alone on the CPU takes a few minutes for 100 GiB. The GPU was tested on 100 GiB with SHA-256 only. Other algorithms on the GPU give correct hashes on smaller files, but a 100 GiB run was not done. Times depend on the disk (this test used a USB SSD).

## Advanced hashing

| Operation | Limits |
|---|---|
| 100 Rounds / 1000 Rounds (SHA-256) | Re-hashes the hex result. Not suitable for storing passwords, even though the card says "Password-strength hashing" |
| HMAC with salt/key (SHA-256, SHA-384, SHA-512, SHA-1, MD5, SHA3-256; not for BLAKE3, CRC32, xxHash32) | CPU only. The key is not saved |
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
- Electron 45 is the current version, and `npm audit` finds no problems in the app's own dependencies. The packaging tools (`electron-builder`) still have moderate advisories.
- No installer, code signing or app icon. `npm run build` has not been tested.
- No automated tests in the repository.
- Tested on Windows 11 only.
