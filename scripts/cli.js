#!/usr/bin/env node

const { ethers } = require('ethers');

const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const provider = new ethers.JsonRpcProvider(RPC_URL);

async function main() {
  const [,, command, ...args] = process.argv;

  console.log('⚡ Solcoin Mainnet CLI (v1.0.0)');
  console.log(`📡 Connected to: ${RPC_URL}\n`);

  try {
    switch (command) {
      case 'status': {
        const stats = await provider.send('solc_stats', []);
        console.log('📊 Solcoin Network Statistics:');
        console.table(stats);
        break;
      }

      case 'block': {
        const blockNum = args[0] || 'latest';
        const block = await provider.getBlock(blockNum);
        console.log(`📦 Block #${block.number}:`);
        console.log(block);
        break;
      }

      case 'balance': {
        const address = args[0];
        if (!address) {
          console.error('❌ Usage: npx ./scripts/cli.js balance <address>');
          return;
        }
        const bal = await provider.getBalance(address);
        console.log(`💰 Address: ${address}`);
        console.log(`🪙 Balance: ${ethers.formatEther(bal)} SOLC`);
        break;
      }

      case 'faucet': {
        const address = args[0];
        const amount = args[1] || '10.0';
        if (!address) {
          console.error('❌ Usage: npx ./scripts/cli.js faucet <address> [amount]');
          return;
        }
        const res = await provider.send('solc_faucet', [address, amount]);
        console.log(`💧 Faucet Granted!`);
        console.log(`Tx Hash    : ${res.txHash}`);
        console.log(`Amount     : ${res.amount} SOLC`);
        console.log(`New Balance: ${res.newBalance} SOLC`);
        break;
      }

      case 'create-wallet': {
        const wallet = ethers.Wallet.createRandom();
        console.log('✨ New Solcoin Wallet Generated:');
        console.log(`Address    : ${wallet.address}`);
        console.log(`Private Key: ${wallet.privateKey}`);
        console.log(`Mnemonic   : ${wallet.mnemonic.phrase}`);
        break;
      }

      default:
        console.log('Usage:');
        console.log('  node scripts/cli.js status                 - Check chain status');
        console.log('  node scripts/cli.js block [number]         - Get block information');
        console.log('  node scripts/cli.js balance <address>      - Check SOLC balance');
        console.log('  node scripts/cli.js faucet <address> [amt] - Request SOLC from faucet');
        console.log('  node scripts/cli.js create-wallet          - Generate a new wallet');
        break;
    }
  } catch (err) {
    console.error('❌ Error:', err.message);
  }
}

main();
