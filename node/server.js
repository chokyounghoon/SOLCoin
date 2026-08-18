const express = require('express');
const http = require('http');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const { ethers } = require('ethers');

const Blockchain = require('./blockchain');
const JsonRpcHandler = require('./rpc');
const db = require('../escrow/db');
const escrowEngine = require('../escrow/engine');
const { startDepositListener } = require('../escrow/listener');

const PORT = process.env.PORT || 8545;

const app = express();
app.use(cors());
app.use(express.json());

const blockchain = new Blockchain();
const rpcHandler = new JsonRpcHandler(blockchain);

// ==========================================
// 1. Standard EVM JSON-RPC Endpoint
// ==========================================
app.post(['/', '/rpc'], async (req, res) => {
  if (Array.isArray(req.body)) {
    const responses = await Promise.all(req.body.map(item => rpcHandler.handleRequest(item)));
    return res.json(responses);
  }
  const response = await rpcHandler.handleRequest(req.body);
  res.json(response);
});

// ==========================================
// 2. Mainnet Explorer & Stats REST API
// ==========================================
app.get('/api/stats', (req, res) => {
  res.json(blockchain.getStats());
});

app.get('/api/blocks', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const recentBlocks = [...blockchain.blocks].reverse().slice(0, limit);
  res.json(recentBlocks);
});

app.get('/api/block/:identifier', (req, res) => {
  const id = req.params.identifier;
  let block;
  if (id.startsWith('0x') && id.length === 66) {
    block = blockchain.getBlockByHash(id);
  } else {
    block = blockchain.getBlockByNumber(id);
  }
  if (!block) return res.status(404).json({ error: 'Block not found' });
  res.json(block);
});

app.get('/api/tx/:hash', (req, res) => {
  const tx = blockchain.getTransaction(req.params.hash);
  if (!tx) return res.status(404).json({ error: 'Transaction not found' });
  res.json(tx);
});

app.get('/api/address/:address', (req, res) => {
  const addr = req.params.address.toLowerCase();
  const balanceWei = blockchain.getBalance(addr);
  const nonce = blockchain.getNonce(addr);

  const relatedTxs = [];
  for (const [_, tx] of blockchain.transactions.entries()) {
    if (tx.from === addr || tx.to === addr) {
      relatedTxs.push(tx);
    }
  }

  res.json({
    address: addr,
    balanceWei: '0x' + balanceWei.toString(16),
    balanceEther: ethers.formatEther(balanceWei),
    nonce,
    transactionCount: relatedTxs.length,
    transactions: relatedTxs.reverse().slice(0, 50)
  });
});

app.get('/api/validators', (req, res) => {
  res.json(blockchain.validators);
});

app.post('/api/faucet', (req, res) => {
  const { address, amount } = req.body;
  if (!address) return res.status(400).json({ error: 'Address is required' });
  try {
    const result = blockchain.faucet(address, amount || '10.0');
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tx/send', (req, res) => {
  const { from, to, value } = req.body;
  if (!from || !to || !value) {
    return res.status(400).json({ error: 'from, to, and value are required' });
  }
  try {
    const valueWei = ethers.parseEther(value.toString());
    const txHash = blockchain.submitTransaction({
      from,
      to,
      value: valueWei.toString()
    });
    res.json({ success: true, txHash, from, to, valueEther: value });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ==========================================
// 3. Off-Chain Escrow & D1 Ledger API
// ==========================================
app.get('/api/escrow/users', (req, res) => {
  const users = db.prepare('SELECT id, username, address, balance, locked_balance, created_at FROM users').all();
  res.json(users);
});

app.get('/api/escrow/trades', (req, res) => {
  const trades = db.prepare(`
    SELECT t.*, s.username as seller_name, b.username as buyer_name
    FROM trades t
    LEFT JOIN users s ON t.seller_id = s.id
    LEFT JOIN users b ON t.buyer_id = b.id
    ORDER BY t.created_at DESC
  `).all();
  res.json(trades);
});

app.get('/api/escrow/audit-logs', (req, res) => {
  const logs = db.prepare(`
    SELECT a.*, u.username 
    FROM audit_logs a
    JOIN users u ON a.user_id = u.id
    ORDER BY a.created_at DESC
    LIMIT 30
  `).all();
  res.json(logs);
});

app.get('/api/escrow/reconciliation', async (req, res) => {
  try {
    const report = await escrowEngine.getReconciliationReport();
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/escrow/trades/create', (req, res) => {
  try {
    const tradeId = escrowEngine.createTrade(req.body);
    res.json({ success: true, tradeId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/escrow/trades/pay', (req, res) => {
  const { tradeId, buyerId, proofUrl } = req.body;
  try {
    escrowEngine.markPaid(tradeId, buyerId, proofUrl);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/escrow/trades/complete', (req, res) => {
  const { tradeId, sellerId } = req.body;
  try {
    escrowEngine.completeTrade(tradeId, sellerId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/escrow/trades/cancel', (req, res) => {
  const { tradeId, requesterId } = req.body;
  try {
    escrowEngine.cancelTrade(tradeId, requesterId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 4. Withdrawal & Admin Approval Pipeline
// ==========================================
app.post('/api/escrow/withdraw', (req, res) => {
  const { userId, targetAddress, amount } = req.body;
  try {
    const withdrawalId = escrowEngine.requestWithdraw(userId, targetAddress, amount);
    res.json({ success: true, withdrawalId, status: 'PENDING_COMPLIANCE' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/admin/withdrawals', (req, res) => {
  const wds = db.prepare(`
    SELECT w.*, u.username 
    FROM withdrawals w
    JOIN users u ON w.user_id = u.id
    ORDER BY w.created_at DESC
  `).all();
  res.json(wds);
});

app.post('/api/admin/withdraw/approve', async (req, res) => {
  const { withdrawalId, notes } = req.body;
  try {
    const result = await escrowEngine.approveWithdrawal(withdrawalId, notes);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/withdraw/reject', (req, res) => {
  const { withdrawalId, reason } = req.body;
  try {
    escrowEngine.rejectWithdrawal(withdrawalId, reason);
    res.json({ success: true, status: 'REJECTED' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 5. WebSocket & Server Launch
// ==========================================
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'CONNECTED', chain: 'Solcoin Mainnet', chainId: blockchain.chainId }));

  const blockListener = (block) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'NEW_BLOCK', data: block }));
    }
  };

  const txListener = (tx) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'NEW_TRANSACTION', data: tx }));
    }
  };

  blockchain.on('newBlock', blockListener);
  blockchain.on('newTransaction', txListener);

  ws.on('close', () => {
    blockchain.off('newBlock', blockListener);
    blockchain.off('newTransaction', txListener);
  });
});

server.listen(PORT, () => {
  console.log(`\n=================================================`);
  console.log(`🚀 SOLCOIN MAINNET & ADMIN ESCROW SERVER ACTIVE!`);
  console.log(`=================================================`);
  console.log(`📡 Network Name   : ${blockchain.chainName}`);
  console.log(`🆔 Chain ID       : ${blockchain.chainId} (Hex: 0x${blockchain.chainId.toString(16)})`);
  console.log(`🪙 Native Token   : ${blockchain.symbol} (${blockchain.decimals} Decimals)`);
  console.log(`⚡ Block Time     : 2.0 Seconds (PoA Clique BFT)`);
  console.log(`🌐 JSON-RPC URL   : http://127.0.0.1:${PORT}`);
  console.log(`🛡️ Admin Approval : Enabled for all withdrawals`);
  console.log(`=================================================\n`);

  startDepositListener();
});
