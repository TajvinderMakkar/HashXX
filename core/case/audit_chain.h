#pragma once
#include <string>
#include "core/case/case_store.h"

namespace hashx {

class AuditChain {
public:
    AuditChain(CaseStore& store) : store_(store) {}
    
    // Append new entry to hash chain (tamper-evident)
    std::string append(const std::string& case_id, const std::string& actor,
                      const std::string& action, const std::string& detail);
    
    // Verify integrity of entire chain
    bool verify(const std::string& case_id, int* tampered_at = nullptr);
    
private:
    CaseStore& store_;
    
    std::string canonicalJson(const std::string& case_id, const std::string& ts_utc,
                             const std::string& actor, const std::string& action,
                             const std::string& detail);
    std::string nowUtc();
};

} // namespace hashx
