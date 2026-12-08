#include "core/case/case_store.h"
#include <fstream>
#include <sstream>

namespace hashx {

CaseStore::CaseStore(const std::string& db_path) : db_path_(db_path) {}

CaseStore::~CaseStore() {
    close();
}

bool CaseStore::open() {
    if (sqlite3_open(db_path_.c_str(), &db_) != SQLITE_OK) {
        return false;
    }
    sqlite3_busy_timeout(db_, 5000);
    return initSchema();
}

void CaseStore::close() {
    if (db_) {
        sqlite3_close(db_);
        db_ = nullptr;
    }
}

bool CaseStore::exec(const std::string& sql) {
    char* err = nullptr;
    int rc = sqlite3_exec(db_, sql.c_str(), nullptr, nullptr, &err);
    if (rc != SQLITE_OK) {
        if (err) sqlite3_free(err);
        return false;
    }
    return true;
}

bool CaseStore::initSchema() {
    // Read schema file
    std::ifstream f("schema/001_init.sql");
    if (!f.is_open()) return false;
    
    std::stringstream buf;
    buf << f.rdbuf();
    return exec(buf.str());
}

bool CaseStore::createCase(const Case& c) {
    sqlite3_stmt* stmt;
    const char* sql = "INSERT INTO cases (id, name, examiner, created_utc, root_path, status) "
                      "VALUES (?, ?, ?, ?, ?, ?)";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_text(stmt, 1, c.id.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, c.name.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, c.examiner.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, c.created_utc.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, c.root_path.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, c.status.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

std::optional<Case> CaseStore::getCase(const std::string& id) {
    sqlite3_stmt* stmt;
    const char* sql = "SELECT id, name, examiner, created_utc, sealed_utc, root_path, status "
                      "FROM cases WHERE id = ?";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return std::nullopt;
    
    sqlite3_bind_text(stmt, 1, id.c_str(), -1, SQLITE_TRANSIENT);
    
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        Case c;
        c.id = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
        c.name = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1));
        c.examiner = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 2));
        c.created_utc = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 3));
        if (sqlite3_column_type(stmt, 4) != SQLITE_NULL)
            c.sealed_utc = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 4));
        c.root_path = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 5));
        c.status = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 6));
        sqlite3_finalize(stmt);
        return c;
    }
    
    sqlite3_finalize(stmt);
    return std::nullopt;
}

bool CaseStore::sealCase(const std::string& id, const std::vector<uint8_t>& pubkey) {
    sqlite3_stmt* stmt;
    const char* sql = "UPDATE cases SET sealed_utc = datetime('now'), pubkey = ?, status = 'sealed' "
                      "WHERE id = ?";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_blob(stmt, 1, pubkey.data(), pubkey.size(), SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, id.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

std::vector<Case> CaseStore::listCases() {
    std::vector<Case> result;
    sqlite3_stmt* stmt;
    const char* sql = "SELECT id, name, examiner, created_utc, sealed_utc, root_path, status "
                      "FROM cases ORDER BY created_utc DESC";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return result;
    
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        Case c;
        c.id = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
        c.name = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1));
        c.examiner = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 2));
        c.created_utc = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 3));
        if (sqlite3_column_type(stmt, 4) != SQLITE_NULL)
            c.sealed_utc = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 4));
        c.root_path = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 5));
        c.status = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 6));
        result.push_back(c);
    }
    
    sqlite3_finalize(stmt);
    return result;
}

bool CaseStore::insertEvidence(const Evidence& e) {
    sqlite3_stmt* stmt;
    const char* sql = "INSERT INTO evidence (id, case_id, rel_path, size, mtime_utc, "
                      "detected_type, type_conf, ext_mismatch, state) "
                      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_text(stmt, 1, e.id.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, e.case_id.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, e.rel_path.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int64(stmt, 4, e.size);
    sqlite3_bind_text(stmt, 5, e.mtime_utc.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, e.detected_type.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt, 7, e.type_conf);
    sqlite3_bind_int(stmt, 8, e.ext_mismatch ? 1 : 0);
    sqlite3_bind_text(stmt, 9, e.state.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

bool CaseStore::updateEvidence(const Evidence& e) {
    sqlite3_stmt* stmt;
    const char* sql = "UPDATE evidence SET sha256 = ?, sha3 = ?, merkle_root = ?, "
                      "state = ?, error_msg = ? WHERE id = ?";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_text(stmt, 1, e.sha256.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, e.sha3.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, e.merkle_root.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, e.state.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, e.error_msg.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, e.id.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

bool CaseStore::insertChunk(const Chunk& c) {
    sqlite3_stmt* stmt;
    const char* sql = "INSERT INTO chunks (evidence_id, idx, off, len, sha256) "
                      "VALUES (?, ?, ?, ?, ?)";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_text(stmt, 1, c.evidence_id.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, c.idx);
    sqlite3_bind_int64(stmt, 3, c.off);
    sqlite3_bind_int64(stmt, 4, c.len);
    sqlite3_bind_text(stmt, 5, c.sha256.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

bool CaseStore::insertAudit(const std::string& case_id, const std::string& ts_utc,
                            const std::string& actor, const std::string& action,
                            const std::string& detail, const std::string& prev_hash,
                            const std::string& entry_hash) {
    sqlite3_stmt* stmt;
    const char* sql = "INSERT INTO audit (case_id, ts_utc, actor, action, detail, prev_hash, entry_hash) "
                      "VALUES (?, ?, ?, ?, ?, ?, ?)";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return false;
    
    sqlite3_bind_text(stmt, 1, case_id.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, ts_utc.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, actor.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, action.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, detail.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, prev_hash.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 7, entry_hash.c_str(), -1, SQLITE_TRANSIENT);
    
    bool ok = sqlite3_step(stmt) == SQLITE_DONE;
    sqlite3_finalize(stmt);
    return ok;
}

std::string CaseStore::lastEntryHash(const std::string& case_id) {
    sqlite3_stmt* stmt;
    const char* sql = "SELECT entry_hash FROM audit WHERE case_id = ? "
                      "ORDER BY seq DESC LIMIT 1";
    
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK)
        return "";
    
    sqlite3_bind_text(stmt, 1, case_id.c_str(), -1, SQLITE_TRANSIENT);
    
    std::string result;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        result = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
    }
    
    sqlite3_finalize(stmt);
    return result;
}

} // namespace hashx

