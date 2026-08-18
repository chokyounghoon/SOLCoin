const { ethers } = require('ethers');
const engine = require('./engine');
const db = require('./db');

const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const provider = new ethers.JsonRpcProvider(RPC_URL);

let lastSyncedBlock = 0;

async function syncOnchainDeposits() {
  try {
    const currentBlockNum = await provider.getBlockNumber();
    if (lastSyncedBlock === 0) {
      lastSyncedBlock = Math.max(0, currentBlockNum - 5);
    }

    while (lastSyncedBlock <= currentBlockNum) {
      const block = await provider.getBlock(lastSyncedBlock, true);
      if (block && block.prefetchedTransactions) {
        for (const tx of block.prefetchedTransactions) {
          const from = tx.from.toLowerCase();
          const to = (tx.to || '').toLowerCase();
          const valueEther = ethers.formatEther(tx.value);

          // Check if destination is Master Wallet or a registered user
          if (to === engine.masterAddress.toLowerCase()) {
            console.log(`[Deposit Detected] Block #${block.number} | From: ${from} | Value: ${valueEther} SOLC`);
            engine.creditDeposit(from, valueEther, tx.hash);
          }
        }
      }
      lastSyncedBlock++;
    }
  } catch (err) {
    // Graceful error retry
  }
}

function startDepositListener() {
  console.log(`📡 Solcoin Deposit Listener Started (Master Wallet: ${engine.masterAddress})`);
  setInterval(syncOnchainDeposits, 2500);
}

module.exports = { startDepositListener };
