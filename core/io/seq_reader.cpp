#include "core/io/seq_reader.h"

namespace hashx {

SeqReader::SeqReader(const std::wstring& path, size_t buffer_size)
    : path_(path), handle_(INVALID_HANDLE_VALUE), file_size_(0), 
      position_(0), buffer_size_(buffer_size) {
}

SeqReader::~SeqReader() {
    close();
}

bool SeqReader::open() {
    handle_ = CreateFileW(
        path_.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ,
        nullptr,
        OPEN_EXISTING,
        FILE_FLAG_SEQUENTIAL_SCAN | FILE_ATTRIBUTE_READONLY,
        nullptr
    );
    
    if (handle_ == INVALID_HANDLE_VALUE) {
        return false;
    }
    
    LARGE_INTEGER size;
    if (!GetFileSizeEx(handle_, &size)) {
        CloseHandle(handle_);
        handle_ = INVALID_HANDLE_VALUE;
        return false;
    }
    
    file_size_ = size.QuadPart;
    position_ = 0;
    return true;
}

void SeqReader::close() {
    if (handle_ != INVALID_HANDLE_VALUE) {
        CloseHandle(handle_);
        handle_ = INVALID_HANDLE_VALUE;
    }
}

int64_t SeqReader::read(uint8_t* buffer, size_t size) {
    if (handle_ == INVALID_HANDLE_VALUE) return -1;
    if (position_ >= file_size_) return 0;
    
    DWORD to_read = static_cast<DWORD>(std::min<int64_t>(size, file_size_ - position_));
    DWORD bytes_read = 0;
    
    if (!ReadFile(handle_, buffer, to_read, &bytes_read, nullptr)) {
        return -1;
    }
    
    position_ += bytes_read;
    return bytes_read;
}

bool SeqReader::readHead(uint8_t* buffer, size_t size) {
    if (handle_ == INVALID_HANDLE_VALUE) return false;
    
    // Save current position
    int64_t saved_pos = position_;
    
    // Seek to start
    LARGE_INTEGER zero = {0};
    if (!SetFilePointerEx(handle_, zero, nullptr, FILE_BEGIN)) {
        return false;
    }
    
    DWORD to_read = static_cast<DWORD>(std::min<int64_t>(size, file_size_));
    DWORD bytes_read = 0;
    
    bool ok = ReadFile(handle_, buffer, to_read, &bytes_read, nullptr);
    
    // Restore position
    LARGE_INTEGER restore;
    restore.QuadPart = saved_pos;
    SetFilePointerEx(handle_, restore, nullptr, FILE_BEGIN);
    
    position_ = saved_pos;
    return ok && bytes_read == to_read;
}

} // namespace hashx
