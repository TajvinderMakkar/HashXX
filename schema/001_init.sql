-- HashX Forensic Case Database Schema
-- Version: 001
-- Created: 2026-12-08

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- Cases table: each forensic investigation
CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    examiner TEXT NOT NULL,
    created_utc TEXT NOT NULL,
    sealed_utc TEXT,
    root_path TEXT,
    pubkey BLOB,
    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'sealed')),
    metadata_json TEXT
);

CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_created ON cases(created_utc);

-- Evidence files
CREATE TABLE IF NOT EXISTS evidence (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    size INTEGER NOT NULL,
    mtime_utc TEXT,
    ads_json TEXT,
    detected_type TEXT,
    type_conf REAL,
    ext_mismatch INTEGER DEFAULT 0,
    sha256 TEXT,
    sha3 TEXT,
    merkle_root TEXT,
    state TEXT DEFAULT 'pending' CHECK(state IN ('pending', 'hashing', 'done', 'error')),
    error_msg TEXT,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX idx_evidence_case ON evidence(case_id);
CREATE INDEX idx_evidence_state ON evidence(state);
CREATE INDEX idx_evidence_sha256 ON evidence(sha256);
CREATE UNIQUE INDEX idx_evidence_case_path ON evidence(case_id, rel_path);

-- Merkle chunks for resumable/partial verify
CREATE TABLE IF NOT EXISTS chunks (
    evidence_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    off INTEGER NOT NULL,
    len INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    PRIMARY KEY (evidence_id, idx),
    FOREIGN KEY (evidence_id) REFERENCES evidence(id) ON DELETE CASCADE
);

CREATE INDEX idx_chunks_evidence ON chunks(evidence_id);

-- Hash-chained audit log (tamper-evident)
CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    ts_utc TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX idx_audit_case ON audit(case_id);
CREATE INDEX idx_audit_ts ON audit(ts_utc);

-- Jobs for async processing
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    params_json TEXT,
    state TEXT DEFAULT 'queued' CHECK(state IN ('queued', 'running', 'done', 'error', 'cancelled')),
    pct REAL DEFAULT 0.0,
    started_utc TEXT,
    finished_utc TEXT,
    error_msg TEXT,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX idx_jobs_case ON jobs(case_id);
CREATE INDEX idx_jobs_state ON jobs(state);

-- Known hash database (NSRL-like for filtering)
CREATE TABLE IF NOT EXISTS known_hashes (
    sha256 TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    category TEXT CHECK(category IN ('good', 'bad', 'neutral')),
    description TEXT
);

CREATE INDEX idx_known_category ON known_hashes(category);

-- Schema version tracking
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_utc TEXT NOT NULL
);

INSERT INTO schema_version (version, applied_utc) VALUES (1, datetime('now'));
