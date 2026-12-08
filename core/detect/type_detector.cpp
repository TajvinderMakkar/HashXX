#include "core/detect/type_detector.h"
#include <cstring>
#include <algorithm>

namespace hashx {

// Magic byte signatures
static const uint8_t PNG_SIG[] = {0x89, 'P', 'N', 'G'};
static const uint8_t JPG_SIG[] = {0xFF, 0xD8, 0xFF};
static const uint8_t PDF_SIG[] = {'%', 'P', 'D', 'F'};
static const uint8_t ZIP_SIG[] = {'P', 'K', 3, 4};
static const uint8_t RAR_SIG[] = {'R', 'a', 'r', '!'};
static const uint8_t GIF_SIG[] = {'G', 'I', 'F', '8'};
static const uint8_t BMP_SIG[] = {'B', 'M'};
static const uint8_t WEBP_SIG[] = {'R', 'I', 'F', 'F'};
static const uint8_t OLE_SIG[] = {0xD0, 0xCF, 0x11, 0xE0};
static const uint8_t MKV_SIG[] = {0x1A, 0x45, 0xDF, 0xA3};
static const uint8_t PE_SIG[] = {'M', 'Z'};
static const uint8_t ELF_SIG[] = {0x7F, 'E', 'L', 'F'};
static const uint8_t SQLITE_SIG[] = {'S', 'Q', 'L', 'i', 't', 'e', ' ', 'f', 'o', 'r', 'm', 'a', 't'};

const TypeDetector::Signature TypeDetector::SIGNATURES[] = {
    {PNG_SIG, 4, 0, FileType::Image},
    {JPG_SIG, 3, 0, FileType::Image},
    {GIF_SIG, 4, 0, FileType::Image},
    {BMP_SIG, 2, 0, FileType::Image},
    {PDF_SIG, 4, 0, FileType::Pdf},
    {ZIP_SIG, 4, 0, FileType::Archive},
    {RAR_SIG, 4, 0, FileType::Archive},
    {OLE_SIG, 4, 0, FileType::Office},
    {MKV_SIG, 4, 0, FileType::Video},
    {PE_SIG, 2, 0, FileType::Executable},
    {ELF_SIG, 4, 0, FileType::Executable},
    {SQLITE_SIG, 13, 0, FileType::Database},
    {nullptr, 0, 0, FileType::Unknown}
};

DetectionResult TypeDetector::detect(const uint8_t* head, size_t n, const std::wstring& ext) {
    DetectionResult result{FileType::Unknown, 0.2, false};
    
    // Check magic bytes
    for (const auto& sig : SIGNATURES) {
        if (!sig.magic) break;
        
        if (n >= sig.offset + sig.len && 
            std::memcmp(head + sig.offset, sig.magic, sig.len) == 0) {
            result.type = sig.type;
            result.confidence = 0.99;
            break;
        }
    }
    
    // RIFF container check (WEBP/AVI/WAV)
    if (result.type == FileType::Unknown && n > 12 && 
        std::memcmp(head, "RIFF", 4) == 0) {
        if (std::memcmp(head + 8, "WEBP", 4) == 0) {
            result.type = FileType::Image;
            result.confidence = 0.98;
        } else if (std::memcmp(head + 8, "AVI ", 4) == 0) {
            result.type = FileType::Video;
            result.confidence = 0.98;
        } else if (std::memcmp(head + 8, "WAVE", 4) == 0) {
            result.type = FileType::Audio;
            result.confidence = 0.98;
        }
    }
    
    // MP4/MOV check (ftyp)
    if (result.type == FileType::Unknown && n > 12 && 
        std::memcmp(head + 4, "ftyp", 4) == 0) {
        result.type = FileType::Video;
        result.confidence = 0.97;
    }
    
    // Text heuristic (if still unknown)
    if (result.type == FileType::Unknown && n > 0) {
        size_t bad = 0;
        for (size_t i = 0; i < n && i < 1024; i++) {
            uint8_t c = head[i];
            // Null byte surrounded by non-null = binary
            if (c == 0 && i + 1 < n && head[i + 1] != 0) {
                bad += 4;
                continue;
            }
            // Control chars (except tab/newline/CR)
            if (c < 9 || (c > 13 && c < 32)) bad++;
        }
        
        size_t check_len = std::min(n, (size_t)1024);
        if (check_len > 0 && (double)bad / check_len < 0.01) {
            result.type = FileType::Text;
            result.confidence = 0.90;
        }
    }
    
    // Check extension mismatch
    FileType ext_type = extensionGuess(ext);
    if (ext_type != FileType::Unknown && ext_type != result.type && result.confidence > 0.5) {
        result.ext_mismatch = true;
    }
    
    return result;
}

FileType TypeDetector::extensionGuess(const std::wstring& ext) {
    std::wstring lower = ext;
    std::transform(lower.begin(), lower.end(), lower.begin(), ::towlower);
    
    if (lower == L".jpg" || lower == L".jpeg" || lower == L".png" || 
        lower == L".gif" || lower == L".bmp" || lower == L".webp") {
        return FileType::Image;
    }
    if (lower == L".mp4" || lower == L".avi" || lower == L".mkv" || 
        lower == L".mov" || lower == L".webm") {
        return FileType::Video;
    }
    if (lower == L".mp3" || lower == L".wav" || lower == L".flac" || lower == L".ogg") {
        return FileType::Audio;
    }
    if (lower == L".pdf") return FileType::Pdf;
    if (lower == L".zip" || lower == L".rar" || lower == L".7z" || lower == L".tar") {
        return FileType::Archive;
    }
    if (lower == L".txt" || lower == L".log" || lower == L".csv") {
        return FileType::Text;
    }
    if (lower == L".exe" || lower == L".dll" || lower == L".so") {
        return FileType::Executable;
    }
    if (lower == L".docx" || lower == L".xlsx" || lower == L".pptx") {
        return FileType::Office;
    }
    if (lower == L".db" || lower == L".sqlite") {
        return FileType::Database;
    }
    
    return FileType::Unknown;
}

std::string TypeDetector::typeToString(FileType t) {
    switch (t) {
        case FileType::Text: return "Text";
        case FileType::Image: return "Image";
        case FileType::Video: return "Video";
        case FileType::Audio: return "Audio";
        case FileType::Pdf: return "PDF";
        case FileType::Archive: return "Archive";
        case FileType::Office: return "Office";
        case FileType::Executable: return "Executable";
        case FileType::Database: return "Database";
        case FileType::DiskImage: return "DiskImage";
        default: return "Unknown";
    }
}

} // namespace hashx
