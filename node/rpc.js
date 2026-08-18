const { ethers } = require('ethers');

class JsonRpcHandler {
  constructor(blockchain) {
    this.blockchain = blockchain;
  }

  async handleRequest(rpcReq) {
    const { id, method, params = [] } = rpcReq;

    try {
      const result = await this.executeMethod(method, params);
      return {
        jsonrpc: '2.0',
        id: id !== undefined ? id : 1,
        result
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: id !== undefined ? id : 1,
        error: {
          code: -32000,
          message: err.message || 'Internal RPC error'
        }
      };
    }
  }

  async executeMethod(method, params) {
    switch (method) {
      case 'eth_chainId':
        return '0x' + this.blockchain.chainId.toString(16);

      case 'net_version':
        return this.blockchain.chainId.toString();

      case 'web3_clientVersion':
        return 'Solcoin-Core/v1.0.0-Mainnet/darwin-arm64';

      case 'eth_blockNumber':
        return '0x' + this.blockchain.getLatestBlock().number.toString(16);

      case 'eth_getBalance': {
        const address = params[0];
        const balanceWei = this.blockchain.getBalance(address);
        return '0x' + balanceWei.toString(16);
      }

      case 'eth_getTransactionCount': {
        const address = params[0];
        const nonce = this.blockchain.getNonce(address);
        return '0x' + nonce.toString(16);
      }

      case 'eth_gasPrice':
        return '0x3b9aca00'; // 1 Gwei

      case 'eth_estimateGas':
        return '0x5208'; // 21,000 gas

      case 'eth_sendRawTransaction': {
        const rawTx = params[0];
        try {
          const parsed = ethers.Transaction.from(rawTx);
          const txHash = this.blockchain.submitTransaction({
            hash: parsed.hash,
            from: parsed.from,
            to: parsed.to,
            value: parsed.value.toString(),
            gas: parsed.gasLimit.toString(),
            gasPrice: parsed.gasPrice ? parsed.gasPrice.toString() : '1000000000',
            data: parsed.data,
            nonce: parsed.nonce
          });
          return txHash;
        } catch (e) {
          throw new Error(`Failed to decode/submit raw tx: ${e.message}`);
        }
      }

      case 'eth_sendTransaction': {
        const txObj = params[0];
        const txHash = this.blockchain.submitTransaction(txObj);
        return txHash;
      }

      case 'eth_getBlockByNumber': {
        const [blockNum, fullTxs] = params;
        const block = this.blockchain.getBlockByNumber(blockNum);
        if (!block) return null;
        return this.formatBlock(block, fullTxs);
      }

      case 'eth_getBlockByHash': {
        const [hash, fullTxs] = params;
        const block = this.blockchain.getBlockByHash(hash);
        if (!block) return null;
        return this.formatBlock(block, fullTxs);
      }

      case 'eth_getTransactionByHash': {
        const [hash] = params;
        const tx = this.blockchain.getTransaction(hash);
        if (!tx) return null;
        return this.formatTx(tx);
      }

      case 'eth_getTransactionReceipt': {
        const [hash] = params;
        const tx = this.blockchain.getTransaction(hash);
        if (!tx || !tx.blockHash) return null;
        return {
          transactionHash: tx.hash,
          transactionIndex: tx.transactionIndex || '0x0',
          blockHash: tx.blockHash,
          blockNumber: tx.blockNumber,
          from: tx.from,
          to: tx.to,
          cumulativeGasUsed: '0x5208',
          gasUsed: '0x5208',
          contractAddress: null,
          logs: [],
          status: '0x1'
        };
      }

      case 'eth_accounts':
        return [
          '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
          '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
        ];

      case 'eth_call':
        return '0x';

      // Solcoin Custom RPC Extensions
      case 'solc_stats':
        return this.blockchain.getStats();

      case 'solc_faucet': {
        const address = params[0];
        const amount = params[1] || '10.0';
        return this.blockchain.faucet(address, amount);
      }

      case 'solc_validators':
        return this.blockchain.validators;

      default:
        throw new Error(`The method ${method} does not exist/is not available`);
    }
  }

  formatBlock(block, fullTxs = false) {
    return {
      number: '0x' + block.number.toString(16),
      hash: block.hash,
      parentHash: block.parentHash,
      nonce: '0x0000000000000042',
      sha3Uncles: '0x1dcc4de8dec75d7aab85b567b6ccd41ad312451b948a7413f0a142fd40d49347',
      logsBloom: '0x' + '0'.repeat(512),
      transactionsRoot: block.transactionsRoot || '0x' + '0'.repeat(64),
      stateRoot: block.stateRoot || '0x' + '1'.repeat(64),
      receiptsRoot: '0x' + '0'.repeat(64),
      miner: block.miner,
      difficulty: '0x1',
      totalDifficulty: '0x' + (block.number + 1).toString(16),
      extraData: block.extraData || '0x',
      size: '0x3e8',
      gasLimit: '0x1c9c380',
      gasUsed: block.gasUsed || '0x0',
      timestamp: '0x' + block.timestamp.toString(16),
      transactions: fullTxs ? (block.transactions || []).map(t => this.formatTx(t)) : (block.transactions || []).map(t => t.hash),
      uncles: []
    };
  }

  formatTx(tx) {
    return {
      hash: tx.hash,
      nonce: tx.nonce,
      blockHash: tx.blockHash,
      blockNumber: tx.blockNumber,
      transactionIndex: tx.transactionIndex || '0x0',
      from: tx.from,
      to: tx.to,
      value: tx.value,
      gasPrice: tx.gasPrice,
      gas: tx.gas,
      input: tx.data || '0x',
      v: '0x1b',
      r: '0x' + '1'.repeat(64),
      s: '0x' + '2'.repeat(64)
    };
  }
}

module.exports = JsonRpcHandler;
