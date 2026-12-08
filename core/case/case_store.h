#pragma once
#include <string>
#include <vector>
#include <optional>
#include <sqlite3.h>

namespace hashx {

struct Case {
    std::string id;
    std::string name;
    std::string examiner;
    std::string created_utc;
    std::string sealed_utc;
    std::string root_path;
    std::vector<uint8_t> pubkey;
    std::string status;
};

struct Evidence {
    std::string id;
    std::string case_id;
    std::string rel_path;
    int64_t size;
    std::string mtime_utc;
    std::string detected_type;
    double type_conf;
    bool ext_mismatch;
    std::string sha256;
    std::string sha3;
    std::string merkle_root;
    std::string state;
    std::string error_msg;
};

struct Chunk {
    std::string evidence_id;
    int idx;
    int64_t off;
    int64_t len;
    std::string sha256;
};

class CaseStore {
public:
    CaseStore(const std::string& db_path);
    ~CaseStore();
    
    bool open();
    void close();
    
    // Cases
    bool createCase(const Case& c);
    std::optional<Case> getCase(const std::string& id);
    bool sealCase(const std::string& id, const std::vector<uint8_t>& pubkey);
    std::vector<Case> listCases();
    
    // Evidence
    bool insertEvidence(const Evidence& e);
    bool updateEvidence(const Evidence& e);
    std::optional<Evidence> getEvidence(const std::string& id);
    std::vector<Evidence> listEvidence(const std::string& case_id);
    
    // Chunks
    bool insertChunk(const Chunk& c);
    std::vector<Chunk> getChunks(const std::string& evidence_id);
    
    // Audit
    bool insertAudit(const std::string& case_id, const std::string& ts_utc,
                     const std::string& actor, const std::string& action,
                     const std::string& detail, const std::string& prev_hash,
                     const std::string& entry_hash);
    std::string lastEntryHash(const std::string& case_id);
    
    // Known hashes
    bool insertKnownHash(const std::string& sha256, const std::string& source,
                        const std::string& category, const std::string& desc);
    std::optional<std::string> lookupKnown(const std::string& sha256);
    
private:
    std::string db_path_;
    sqlite3* db_ = nullptr;
    
    bool exec(const std::string& sql);
    bool initSchema();
};

} // namespace hashx
