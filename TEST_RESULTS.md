# Test results (14 December 2026, one Windows 11 PC)

90 sample files, 10 in each category, were run through the app (window hidden).

| Check | Result |
|---|---|
| MD5, SHA-1, SHA-256, SHA-384, SHA-512, SHA3-256, CRC32, xxHash32 of all 90 files, compared with values made by Python | 720 of 720 equal |
| File details (GPS, camera, author, pages, message counts, DVR channel and time, sizes, formats) | 172 of 172 as expected |
| PDF / HTML report: ID, MAC address, watermark, only the chosen algorithms, no user name or full path, master hash only when allowed | Passed |
| Trace report: genuine, edited, made elsewhere | Passed |

BLAKE3 is not in the comparison: no second BLAKE3 tool was installed. It was checked earlier against the official test vectors.

## Files tested

| Category | 10 files | Where they came from |
|---|---|---|
| Photos | 3 JPEG with GPS, JPEG, PNG, GIF, BMP, WebP, TIFF, a JPEG renamed to .txt | Generated |
| Videos | MP4 (with GPS), MOV, AVI, MKV, WebM, MPG, TS, WMV, FLV, 3GP | Made with FFmpeg |
| DVR | 3 DAV (Dahua / CP Plus style), Hikvision style MP4, H.264, H.265, TS, ASF, AVI, MKV | **Synthetic samples**, not exports from a real DVR |
| Audio | MP3, M4A, FLAC, OGG, OPUS, WAV, AAC, WMA, AMR, AC3 | Made with FFmpeg |
| Documents | 2 PDF, DOCX, PPTX, XLSX, ODT, TXT, CSV, HTML, JSON | Generated |
| WhatsApp | 8 chat exports (Android and iPhone styles), 2 zipped exports | **Synthetic chats** |
| Logs | 10 .log files | Generated |
| Applications | 5 EXE, 1 DLL, APK, JAR, BAT, PS1 | Windows system files and generated files |
| Archives | 4 ZIP, 2 7Z, TAR, TAR.GZ, GZ, ISO (dummy) | Generated |

Not tested: real DVR exports, real WhatsApp exports, HEIC photos, RAR, very large files of each type (one 100 GiB file was tested earlier, see FEATURES.md).

## Common DVR export formats

From general knowledge of these brands, not checked against their devices. Formats differ by model and firmware.

| Brand | Usual export choices |
|---|---|
| Hikvision | MP4 (often a private stream inside), AVI |
| Dahua | DAV, MP4, AVI, ASF |
| CP Plus | DAV, MP4, AVI |
| Uniview | MP4, TS |
| Hanwha (Samsung) | SEC (with its own player), AVI |
| Axis | MKV |
| Bosch, Honeywell and others | Own format with a player, or MP4 / AVI |

The app can hash any of them, because hashing reads the bytes. Details (channel, recording time) are read for DAV files; video details for the others depend on FFmpeg being able to open them.
