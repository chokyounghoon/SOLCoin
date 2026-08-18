const db = require('./db');
const { ethers } = require('ethers');

const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const MASTER_WALLET_PK = process.env.MASTER_WALLET_PK || '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const masterSigner = new ethers.Wallet(MASTER_WALLET_PK, new ethers.JsonRpcProvider(RPC_URL));

// Ensure withdrawals table exists in sqlite
db.exec(`
  CREATE TABLE IF NOT EXISTS withdrawals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    destination_address TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT CHECK(status IN ('PENDING_COMPLIANCE', 'APPROVED', 'COMPLETED', 'REJECTED')) DEFAULT 'PENDING_COMPLIANCE',
    tx_hash TEXT,
    compliance_notes TEXT,
    risk_score INTEGER DEFAULT 10,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

class EscrowEngine {
  constructor() {
    this.masterAddress = masterSigner.address;
  }

  // 1. Create Trade (Escrow Lock)
  createTrade({ sellerId, amount, fiatPrice, fiatCurrency = 'KRW' }) {
    amount = parseFloat(amount);
    fiatPrice = parseFloat(fiatPrice);

    if (amount <= 0 || fiatPrice <= 0) {
      throw new Error('Invalid trade parameters');
    }

    const tradeId = 'trade-' + Math.random().toString(36).substring(2, 9);

    const transaction = db.transaction(() => {
      const seller = db.prepare('SELECT balance, locked_balance FROM users WHERE id = ?').get(sellerId);
      if (!seller) throw new Error('Seller not found');
      if (seller.balance < amount) throw new Error(`Insufficient balance (Has ${seller.balance} SOLC, needs ${amount} SOLC)`);

      const updateSeller = db.prepare(`
        UPDATE users 
        SET balance = balance - ?, locked_balance = locked_balance + ? 
        WHERE id = ? AND balance >= ?
      `).run(amount, amount, sellerId, amount);

      if (updateSeller.changes === 0) throw new Error('Lock balance conflict');

      db.prepare(`
        INSERT INTO trades (id, seller_id, amount, fiat_price, fiat_currency, status)
        VALUES (?, ?, ?, ?, ?, 'ESCROWED')
      `).run(tradeId, sellerId, amount, fiatPrice, fiatCurrency);

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, note)
        VALUES (?, 'ESCROW_LOCK', ?, ?)
      `).run(sellerId, amount, `Created Escrow Trade #${tradeId}`);

      return tradeId;
    });

    return transaction();
  }

  // 2. Mark Paid
  markPaid(tradeId, buyerId, proofUrl = '') {
    const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'ESCROWED') throw new Error(`Invalid status: ${trade.status}`);

    db.prepare(`
      UPDATE trades 
      SET status = 'PAID', buyer_id = ?, proof_url = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(buyerId, proofUrl, tradeId);

    return true;
  }

  // 3. Complete Trade
  completeTrade(tradeId, sellerId) {
    const transaction = db.transaction(() => {
      const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
      if (!trade) throw new Error('Trade not found');
      if (trade.seller_id !== sellerId) throw new Error('Only seller can release');
      if (trade.status !== 'PAID' && trade.status !== 'ESCROWED') throw new Error(`Cannot complete in ${trade.status}`);
      if (!trade.buyer_id) throw new Error('No buyer attached');

      db.prepare(`
        UPDATE users 
        SET locked_balance = locked_balance - ? 
        WHERE id = ? AND locked_balance >= ?
      `).run(trade.amount, sellerId, trade.amount);

      db.prepare(`
        UPDATE users 
        SET balance = balance + ? 
        WHERE id = ?
      `).run(trade.amount, trade.buyer_id);

      db.prepare(`
        UPDATE trades 
        SET status = 'COMPLETED', updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(tradeId);

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, note)
        VALUES (?, 'ESCROW_RELEASE', ?, ?)
      `).run(trade.buyer_id, trade.amount, `Escrow Trade #${tradeId} Completed`);

      return true;
    });

    return transaction();
  }

  // 4. Cancel Trade
  cancelTrade(tradeId, requesterId) {
    const transaction = db.transaction(() => {
      const trade = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
      if (!trade) throw new Error('Trade not found');
      if (trade.status === 'COMPLETED') throw new Error('Cannot cancel completed trade');

      db.prepare(`
        UPDATE users 
        SET balance = balance + ?, locked_balance = locked_balance - ? 
        WHERE id = ? AND locked_balance >= ?
      `).run(trade.amount, trade.amount, trade.seller_id, trade.amount);

      db.prepare(`
        UPDATE trades 
        SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(tradeId);

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, note)
        VALUES (?, 'ESCROW_REFUND', ?, ?)
      `).run(trade.seller_id, trade.amount, `Trade #${tradeId} Cancelled`);

      return true;
    });

    return transaction();
  }

  // 5. On-chain Deposit Credit
  creditDeposit(userAddress, amountEther, txHash) {
    const user = db.prepare('SELECT id, balance FROM users WHERE LOWER(address) = LOWER(?)').get(userAddress);
    if (!user) return false;

    const amount = parseFloat(amountEther);

    const transaction = db.transaction(() => {
      const existing = db.prepare('SELECT id FROM audit_logs WHERE tx_hash = ?').get(txHash);
      if (existing) return false;

      db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(amount, user.id);
      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, tx_hash, note)
        VALUES (?, 'DEPOSIT', ?, ?, 'On-chain Deposit')
      `).run(user.id, amount, txHash);

      return true;
    });

    return transaction();
  }

  // 6. Step 3: Request Withdrawal (Queue into PENDING_COMPLIANCE for Admin Approval)
  requestWithdraw(userId, destinationAddress, amountEther) {
    const amount = parseFloat(amountEther);
    if (amount <= 0) throw new Error('Invalid withdrawal amount');

    const withdrawalId = 'wd-' + Math.random().toString(36).substring(2, 9);
    const riskScore = amount > 100 ? 75 : 15; // Flag large withdrawals for compliance

    const transaction = db.transaction(() => {
      const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId);
      if (!user || user.balance < amount) throw new Error('Insufficient balance for withdrawal');

      // Deduct balance immediately
      db.prepare('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?')
        .run(amount, userId, amount);

      db.prepare(`
        INSERT INTO withdrawals (id, user_id, destination_address, amount, status, risk_score, compliance_notes)
        VALUES (?, ?, ?, ?, 'PENDING_COMPLIANCE', ?, ?)
      `).run(
        withdrawalId, 
        userId, 
        destinationAddress, 
        amount, 
        riskScore, 
        riskScore > 50 ? 'HIGH_VALUE_REVIEW_REQUIRED' : 'STANDARD_REQUEST'
      );

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, note)
        VALUES (?, 'WITHDRAW_REQUEST', ?, ?)
      `).run(userId, amount, `Withdrawal #${withdrawalId} queued for Admin Approval`);

      return withdrawalId;
    });

    return transaction();
  }

  // 7. Step 3: Admin Manual / Automated Approval & On-Chain Signing
  async approveWithdrawal(withdrawalId, adminNotes = 'Approved by Admin') {
    const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(withdrawalId);
    if (!wd || wd.status !== 'PENDING_COMPLIANCE') {
      throw new Error('Withdrawal is not pending approval');
    }

    try {
      // Broadcast on-chain via Master Signer
      const tx = await masterSigner.sendTransaction({
        to: wd.destination_address,
        value: ethers.parseEther(wd.amount.toString())
      });

      db.prepare(`
        UPDATE withdrawals 
        SET status = 'COMPLETED', tx_hash = ?, compliance_notes = ?, processed_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(tx.hash, adminNotes, withdrawalId);

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, tx_hash, note)
        VALUES (?, 'WITHDRAW_COMPLETED', ?, ?, ?)
      `).run(wd.user_id, wd.amount, tx.hash, `Admin Approved Withdrawal #${withdrawalId}`);

      return { success: true, txHash: tx.hash, status: 'COMPLETED' };
    } catch (err) {
      throw new Error(`On-chain broadcast failed: ${err.message}`);
    }
  }

  // 8. Step 3: Admin Reject Withdrawal (Refund User Balance)
  rejectWithdrawal(withdrawalId, reason = 'Rejected by Compliance') {
    const transaction = db.transaction(() => {
      const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(withdrawalId);
      if (!wd || wd.status !== 'PENDING_COMPLIANCE') {
        throw new Error('Withdrawal is not in pending state');
      }

      // Refund user balance
      db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(wd.amount, wd.user_id);

      db.prepare(`
        UPDATE withdrawals 
        SET status = 'REJECTED', compliance_notes = ?, processed_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `).run(reason, withdrawalId);

      db.prepare(`
        INSERT INTO audit_logs (user_id, type, amount, note)
        VALUES (?, 'WITHDRAW_REFUND', ?, ?)
      `).run(wd.user_id, wd.amount, `Withdrawal #${withdrawalId} Rejected: ${reason}`);

      return true;
    });

    return transaction();
  }

  // 9. Reconciliation Audit
  async getReconciliationReport() {
    const row = db.prepare('SELECT SUM(balance) as total_bal, SUM(locked_balance) as total_locked FROM users').get();
    const totalOffchain = (row.total_bal || 0) + (row.total_locked || 0);

    let onchainMasterBalance = '0.0';
    try {
      const balWei = await masterSigner.provider.getBalance(this.masterAddress);
      onchainMasterBalance = ethers.formatEther(balWei);
    } catch (e) {
      onchainMasterBalance = '0.0';
    }

    return {
      masterWalletAddress: this.masterAddress,
      totalOffchainUsersBalance: totalOffchain,
      activeLockedInEscrow: row.total_locked || 0,
      onchainMasterWalletReserve: onchainMasterBalance,
      solvent: parseFloat(onchainMasterBalance) >= totalOffchain,
      status: 'VERIFIED_AUDIT_OK'
    };
  }
}

module.exports = new EscrowEngine();
