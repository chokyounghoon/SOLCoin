const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../data/escrow.db');
const dataDir = path.join(__dirname, '../data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize schema
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schemaSql);

// Seed default users if empty
const userCount = db.prepare('SELECT count(*) as cnt FROM users').get().cnt;
if (userCount === 0) {
  const seedUsers = [
    { id: 'user-alice', username: 'Alice (Seller)', address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', balance: 500.0 },
    { id: 'user-bob', username: 'Bob (Buyer)', address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', balance: 50.0 },
    { id: 'user-charlie', username: 'Charlie (Trader)', address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906', balance: 120.0 }
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, address, balance) 
    VALUES (@id, @username, @address, @balance)
  `);

  for (const u of seedUsers) {
    insertUser.run(u);
    db.prepare(`
      INSERT INTO audit_logs (user_id, type, amount, note)
      VALUES (?, 'INITIAL_SEED', ?, 'Initial Demo Balance')
    `).run(u.id, u.balance);
  }
}

module.exports = db;
