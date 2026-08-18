const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { hashData, verifySignature } = require('./crypto');
const EventEmitter = require('events');

class Blockchain extends EventEmitter {
  constructor() {
    super();
    this.genesisPath = path.join(__dirname, '../config/genesis.json');
    this.genesisConfig = JSON.parse(fs.readFileSync(this.genesisPath, 'utf8'));

    this.chainId = this.genesisConfig.config.chainId || 7788;
    this.chainName = this.genesisConfig.config.chainName || 'Solcoin Mainnet';
    this.symbol = this.genesisConfig.config.symbol || 'SOLC';
    this.decimals = this.genesisConfig.config.decimals || 18;

    this.blocks = [];
    this.transactions = new Map(); // txHash -> tx
    this.mempool = [];
    this.balances = new Map(); // address (lowercase) -> BigInt (wei)
    this.nonces = new Map(); // address (lowercase) -> number
    this.validators = [
      {
        name: 'Solcoin Genesis Validator #1 (Core Foundation)',
        address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
        stake: '100000000',
        status: 'Active',
        uptime: '99.99%'
      },
      {
        name: 'Solcoin Ecosystem Validator #2',
        address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        stake: '50000000',
        status: 'Active',
        uptime: '99.98%'
      },
      {
        name: 'Solcoin Community Validator #3',
        address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
        stake: '30000000',
        status: 'Active',
        uptime: '100.0%'
      }
    ];

    this.initGenesis();
    this.startBlockProduction();
  }

  initGenesis() {
    // 1. Initial Balances
    const alloc = this.genesisConfig.alloc;
    for (const [address, data] of Object.entries(alloc)) {
      const addr = address.toLowerCase();
      const balanceWei = BigInt(data.balance);
      this.balances.set(addr, balanceWei);
      this.nonces.set(addr, 0);
    }

    // 2. Genesis Block
    const genesisBlock = {
      number: 0,
      hash: '0x' + '0'.repeat(64),
      parentHash: '0x' + '0'.repeat(64),
      timestamp: Math.floor(Date.now() / 1000) - 86400, // 1 day ago
      miner: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      transactions: [],
      gasUsed: 0,
      gasLimit: parseInt(this.genesisConfig.gasLimit, 16) || 30000000,
      difficulty: '0x1',
      extraData: this.genesisConfig.extraData || '0x',
      stateRoot: '0x' + '1'.repeat(64)
    };

    genesisBlock.hash = hashData(genesisBlock);
    this.blocks.push(genesisBlock);
  }

  getBalance(address) {
    if (!address) return 0n;
    const addr = address.toLowerCase();
    return this.balances.get(addr) || 0n;
  }

  getNonce(address) {
    if (!address) return 0;
    const addr = address.toLowerCase();
    return this.nonces.get(addr) || 0;
  }

  getLatestBlock() {
    return this.blocks[this.blocks.length - 1];
  }

  getBlockByNumber(num) {
    if (num === 'latest') return this.getLatestBlock();
    if (num === 'earliest' || num === '0x0') return this.blocks[0];
    if (num === 'pending') return this.getLatestBlock();

    const n = typeof num === 'string' && num.startsWith('0x') ? parseInt(num, 16) : Number(num);
    return this.blocks.find(b => b.number === n) || null;
  }

  getBlockByHash(hash) {
    return this.blocks.find(b => b.hash.toLowerCase() === hash.toLowerCase()) || null;
  }

  getTransaction(txHash) {
    return this.transactions.get(txHash.toLowerCase()) || null;
  }

  submitTransaction(txData) {
    // Normalizes transaction
    const from = (txData.from || '').toLowerCase();
    const to = (txData.to || '').toLowerCase();
    const value = BigInt(txData.value || '0');
    const gasLimit = BigInt(txData.gas || txData.gasLimit || '21000');
    const gasPrice = BigInt(txData.gasPrice || '1000000000'); // 1 Gwei
    const data = txData.data || '0x';
    const nonce = txData.nonce !== undefined ? Number(txData.nonce) : this.getNonce(from);

    // Validation
    const senderBalance = this.getBalance(from);
    const totalCost = value + (gasLimit * gasPrice);

    if (senderBalance < totalCost) {
      throw new Error(`Insufficient funds: account has ${ethers.formatEther(senderBalance)} SOLC, needs ${ethers.formatEther(totalCost)} SOLC`);
    }

    const tx = {
      hash: txData.hash || ethers.keccak256(ethers.toUtf8Bytes(`${from}-${to}-${value.toString()}-${nonce}-${Date.now()}`)),
      from,
      to,
      value: '0x' + value.toString(16),
      valueEther: ethers.formatEther(value),
      gas: '0x' + gasLimit.toString(16),
      gasPrice: '0x' + gasPrice.toString(16),
      data,
      nonce: '0x' + nonce.toString(16),
      blockNumber: null,
      blockHash: null,
      transactionIndex: null,
      status: '0x1', // Success
      timestamp: Math.floor(Date.now() / 1000)
    };

    // Deduct preliminary balance & advance nonce
    this.balances.set(from, senderBalance - totalCost);
    this.nonces.set(from, nonce + 1);

    // If destination, stage balance credit (will be credited on block inclusion)
    const receiverBalance = this.getBalance(to);
    this.balances.set(to, receiverBalance + value);

    this.mempool.push(tx);
    this.transactions.set(tx.hash.toLowerCase(), tx);

    this.emit('newTransaction', tx);
    return tx.hash;
  }

  faucet(recipientAddress, amountEther = '10.0') {
    const amountWei = ethers.parseEther(amountEther.toString());
    const to = recipientAddress.toLowerCase();
    const currentBal = this.getBalance(to);
    this.balances.set(to, currentBal + amountWei);

    const genesisValidator = '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266';
    const faucetTx = {
      hash: ethers.keccak256(ethers.toUtf8Bytes(`faucet-${to}-${Date.now()}`)),
      from: genesisValidator,
      to,
      value: '0x' + amountWei.toString(16),
      valueEther: amountEther.toString(),
      gas: '0x5208', // 21000
      gasPrice: '0x3b9aca00',
      data: '0x',
      nonce: '0x' + this.getNonce(genesisValidator).toString(16),
      blockNumber: null,
      blockHash: null,
      status: '0x1',
      type: 'FAUCET_GRANT',
      timestamp: Math.floor(Date.now() / 1000)
    };

    this.mempool.push(faucetTx);
    this.transactions.set(faucetTx.hash.toLowerCase(), faucetTx);
    this.emit('newTransaction', faucetTx);

    return {
      txHash: faucetTx.hash,
      amount: amountEther,
      recipient: to,
      newBalance: ethers.formatEther(this.getBalance(to))
    };
  }

  startBlockProduction() {
    const blockTimeMs = (this.genesisConfig.config.clique?.period || 2) * 1000;

    setInterval(() => {
      this.produceBlock();
    }, blockTimeMs);
  }

  produceBlock() {
    const parentBlock = this.getLatestBlock();
    const blockNumber = parentBlock.number + 1;
    const timestamp = Math.floor(Date.now() / 1000);

    // Pick transactions from mempool (up to 50 txs per block)
    const txsToInclude = this.mempool.splice(0, 50);

    // Calculate gas used
    let gasUsed = 0n;
    txsToInclude.forEach((tx, idx) => {
      tx.blockNumber = '0x' + blockNumber.toString(16);
      tx.blockNumberDecimal = blockNumber;
      tx.transactionIndex = '0x' + idx.toString(16);
      gasUsed += 21000n;
    });

    // Select validator via round-robin
    const validatorIdx = blockNumber % this.validators.length;
    const miner = this.validators[validatorIdx].address;

    const blockHeader = {
      number: blockNumber,
      parentHash: parentBlock.hash,
      timestamp,
      miner,
      transactions: txsToInclude,
      transactionsRoot: '0x' + ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(txsToInclude))).substring(2),
      gasUsed: '0x' + gasUsed.toString(16),
      gasLimit: '0x1c9c380', // 30,000,000
      difficulty: '0x1',
      extraData: '0x536f6c636f696e4d61696e6e6574' // "SolcoinMainnet" in hex
    };

    const blockHash = hashData(blockHeader);
    const block = {
      ...blockHeader,
      hash: blockHash,
      numberHex: '0x' + blockNumber.toString(16)
    };

    // Update txs with blockHash
    txsToInclude.forEach(tx => {
      tx.blockHash = blockHash;
    });

    this.blocks.push(block);
    
    // Keep last 1000 blocks in memory
    if (this.blocks.length > 1000) {
      this.blocks.shift();
    }

    this.emit('newBlock', block);
  }

  getStats() {
    const latestBlock = this.getLatestBlock();
    let totalTxs = 0;
    for (const b of this.blocks) {
      totalTxs += (b.transactions || []).length;
    }

    let totalSupply = 0n;
    for (const [_, bal] of this.balances.entries()) {
      totalSupply += bal;
    }

    return {
      chainId: this.chainId,
      chainName: this.chainName,
      symbol: this.symbol,
      blockHeight: latestBlock.number,
      latestBlockHash: latestBlock.hash,
      totalTransactions: totalTxs,
      mempoolSize: this.mempool.length,
      activeValidators: this.validators.length,
      blockTime: `${this.genesisConfig.config.clique?.period || 2}s`,
      totalSupply: ethers.formatEther(totalSupply),
      networkHealth: '100% Operational',
      consensus: 'Proof of Authority (PoA / Clique BFT)'
    };
  }
}

module.exports = Blockchain;
