#pragma once
#include <string>
#include <vector>
#include <cstdint>
#include <windows.h>

namespace hashx {

// Sequential reader for large files (100GB+)
// Uses overlapped I/O with ring buffer for maximum throughput
class SeqReader {
public:
    SeqReader(const std::wstring& path, size_t buffer_size = 4 * 1024 * 1024);
    ~SeqReader();
    
    bool open();
    void close();
    
    // Read next chunk (blocking)
    // Returns bytes read, 0 on EOF, -1 on error
    int64_t read(uint8_t* buffer, size_t size);
    
    // Read first N bytes (for type detection)
    bool readHead(uint8_t* buffer, size_t size);
    
    int64_t fileSize() const { return file_size_; }
    int64_t position() const { return position_; }
    bool isOpen() const { return handle_ != INVALID_HANDLE_VALUE; }
    
private:
    std::wstring path_;
    HANDLE handle_;
    int64_t file_size_;
    int64_t position_;
    size_t buffer_size_;
};

} // namespace hashx
