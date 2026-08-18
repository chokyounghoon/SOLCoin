-- Cloudflare D1 / SQLite Escrow Database Schema

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    address TEXT UNIQUE NOT NULL,
    balance REAL DEFAULT 0.0 CHECK(balance >= 0),
    locked_balance REAL DEFAULT 0.0 CHECK(locked_balance >= 0),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trades (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    buyer_id TEXT,
    amount REAL NOT NULL,
    fiat_price REAL NOT NULL,
    fiat_currency TEXT DEFAULT 'KRW',
    status TEXT CHECK(status IN ('ESCROWED', 'PAID', 'COMPLETED', 'CANCELLED', 'DISPUTED')) DEFAULT 'ESCROWED',
    proof_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seller_id) REFERENCES users(id),
    FOREIGN KEY (buyer_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    tx_hash TEXT,
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS onchain_sync (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
