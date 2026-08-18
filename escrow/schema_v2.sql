-- =========================================================
-- Solcoin Off-Chain Escrow & Ledger Database Schema (Cloudflare D1)
-- =========================================================

-- 1. Users Table (User balances and deposit mapping)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    deposit_address TEXT UNIQUE NOT NULL, -- User-specific assigned deposit address on Solcoin Mainnet
    balance REAL DEFAULT 0.0 CHECK(balance >= 0), -- Available off-chain balance
    locked_balance REAL DEFAULT 0.0 CHECK(locked_balance >= 0), -- Balance locked in active escrow trades
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Transaction Logs Table (On-Chain Deposit Tracker & Deduplication)
CREATE TABLE IF NOT EXISTS tx_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tx_hash TEXT UNIQUE NOT NULL,
    block_number INTEGER NOT NULL,
    from_address TEXT NOT NULL,
    to_address TEXT NOT NULL,
    user_id TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT CHECK(status IN ('PROCESSED', 'FAILED')) DEFAULT 'PROCESSED',
    processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 3. Trades Table (Strict State Machine for Escrow)
-- State Flow: CREATED -> ESCROWED -> PAID -> COMPLETED (or CANCELLED / DISPUTED)
CREATE TABLE IF NOT EXISTS trades (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    buyer_id TEXT,
    amount REAL NOT NULL,
    price REAL NOT NULL,
    currency TEXT DEFAULT 'KRW',
    status TEXT CHECK(status IN ('CREATED', 'ESCROWED', 'PAID', 'COMPLETED', 'CANCELLED', 'DISPUTED')) DEFAULT 'CREATED',
    proof_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seller_id) REFERENCES users(id),
    FOREIGN KEY (buyer_id) REFERENCES users(id)
);

-- 4. Withdrawals Table (Compliance & Multi-Step Security Pipeline)
-- State Flow: REQUESTED -> PENDING_COMPLIANCE -> SIGNING -> BROADCAST -> COMPLETED (or REJECTED / FAILED)
CREATE TABLE IF NOT EXISTS withdrawals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    destination_address TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT CHECK(status IN ('REQUESTED', 'PENDING_COMPLIANCE', 'APPROVED', 'SIGNING', 'BROADCAST', 'COMPLETED', 'REJECTED', 'FAILED')) DEFAULT 'REQUESTED',
    tx_hash TEXT,
    compliance_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 5. Sync State (Sync pointer for cron trigger scanner)
CREATE TABLE IF NOT EXISTS sync_state (
    key TEXT PRIMARY KEY,
    last_scanned_block INTEGER NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for high throughput scanning and matching
CREATE INDEX IF NOT EXISTS idx_users_deposit ON users(deposit_address);
CREATE INDEX IF NOT EXISTS idx_tx_logs_hash ON tx_logs(tx_hash);
CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);
