#pragma once
#include <mutex>
#include <condition_variable>
#include <deque>
#include <optional>

namespace hashx {

template<typename T>
class BoundedQueue {
public:
    explicit BoundedQueue(size_t capacity) : capacity_(capacity), cancelled_(false) {}
    
    void push(T value) {
        std::unique_lock<std::mutex> lock(mutex_);
        cv_.wait(lock, [this] { return queue_.size() < capacity_ || cancelled_; });
        
        if (cancelled_) return;
        
        queue_.push_back(std::move(value));
        cv_.notify_all();
    }
    
    std::optional<T> pop() {
        std::unique_lock<std::mutex> lock(mutex_);
        cv_.wait(lock, [this] { return !queue_.empty() || cancelled_; });
        
        if (cancelled_ && queue_.empty()) {
            return std::nullopt;
        }
        
        T value = std::move(queue_.front());
        queue_.pop_front();
        cv_.notify_all();
        return value;
    }
    
    bool tryPop(T& out, int timeout_ms) {
        std::unique_lock<std::mutex> lock(mutex_);
        if (!cv_.wait_for(lock, std::chrono::milliseconds(timeout_ms),
                         [this] { return !queue_.empty() || cancelled_; })) {
            return false;
        }
        
        if (cancelled_ && queue_.empty()) {
            return false;
        }
        
        out = std::move(queue_.front());
        queue_.pop_front();
        cv_.notify_all();
        return true;
    }
    
    void cancel() {
        std::unique_lock<std::mutex> lock(mutex_);
        cancelled_ = true;
        cv_.notify_all();
    }
    
    void reset() {
        std::unique_lock<std::mutex> lock(mutex_);
        cancelled_ = false;
        queue_.clear();
    }
    
    size_t size() const {
        std::unique_lock<std::mutex> lock(mutex_);
        return queue_.size();
    }
    
    bool empty() const {
        std::unique_lock<std::mutex> lock(mutex_);
        return queue_.empty();
    }

private:
    size_t capacity_;
    bool cancelled_;
    std::deque<T> queue_;
    mutable std::mutex mutex_;
    std::condition_variable cv_;
};

} // namespace hashx
