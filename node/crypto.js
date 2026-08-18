const { ethers } = require('ethers');

function hashData(data) {
  if (typeof data === 'object') {
    data = JSON.stringify(data);
  }
  return ethers.keccak256(ethers.toUtf8Bytes(data));
}

function verifySignature(from, hash, signature) {
  try {
    const recoveredAddress = ethers.recoverAddress(hash, signature);
    return recoveredAddress.toLowerCase() === from.toLowerCase();
  } catch (err) {
    return false;
  }
}

function generateWallet() {
  const wallet = ethers.Wallet.createRandom();
  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
    mnemonic: wallet.mnemonic ? wallet.mnemonic.phrase : ''
  };
}

module.exports = {
  hashData,
  verifySignature,
  generateWallet
};
