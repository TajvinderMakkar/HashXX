#pragma once
#include <cstdint>
#include <string>

namespace hashx {

enum class FileType {
    Unknown,
    Text,
    Image,
    Video,
    Audio,
    Pdf,
    Archive,
    Office,
    Executable,
    Database,
    DiskImage
};

struct DetectionResult {
    FileType type;
    double confidence;
    bool ext_mismatch;
};

class TypeDetector {
public:
    // Detect from first 4KB of file + extension
    static DetectionResult detect(const uint8_t* head, size_t n, const std::wstring& ext);
    
    static std::string typeToString(FileType t);
    static FileType extensionGuess(const std::wstring& ext);
    
private:
    struct Signature {
        const uint8_t* magic;
        size_t len;
        size_t offset;
        FileType type;
    };
    
    static const Signature SIGNATURES[];
};

} // namespace hashx
