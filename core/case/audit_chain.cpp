#include "core/case/audit_chain.h"
#include "core/hash/sha256.h"
#include <chrono>
#include <iomanip>
#include <sstream>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace hashx {

std::string AuditChain::nowUtc() {
    auto now = std::chrono::system_clock::now();
    auto time_t_now = std::chrono::system_clock::to_time_t(now);
    std::tm tm;
    gmtime_s(&tm, &time_t_now);
    
    std::ostringstream oss;
    oss << std::put_time(&tm, "%Y-%m-%dT%H:%M:%SZ");
    return oss.str();
}

std::string AuditChain::canonicalJson(const std::string& case_id, const std::string& ts_utc,
                                     const std::string& actor, const std::string& action,
                                     const std::string& detail) {
    // Sorted keys for canonical form
    json j = {
        {"action", action},
        {"actor", actor},
        {"case", case_id},
        {"detail", detail},
        {"ts", ts_utc}
    };
    return j.dump();
}

std::string AuditChain::append(const std::string& case_id, const std::string& actor,
                              const std::string& action, const std::string& detail) {
    // Get previous hash
    std::string prev_hash = store_.lastEntryHash(case_id);
    
    // Create canonical JSON
    std::string ts = nowUtc();
    std::string canon = canonicalJson(case_id, ts, actor, action, detail);
    
    // Hash chain: SHA256(prev_hash + canonical_json)
    std::string combined = prev_hash + canon;
    uint8_t hash[32];
    sha256_compute(reinterpret_cast<const uint8_t*>(combined.data()), 
                   combined.size(), hash);
    
    std::string entry_hash = hex_encode(hash, 32);
    
    // Insert into database
    store_.insertAudit(case_id, ts, actor, action, detail, prev_hash, entry_hash);
    
    return entry_hash;
}

bool AuditChain::verify(const std::string& case_id, int* tampered_at) {
    // TODO: Implement full chain verification
    // Read all audit entries in order
    // Recompute each hash and compare with stored hash
    // If mismatch, set tampered_at to sequence number
    return true;
}

} // namespace hashx
