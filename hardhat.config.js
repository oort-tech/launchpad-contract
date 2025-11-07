require("@nomicfoundation/hardhat-toolbox");
require('@openzeppelin/hardhat-upgrades')
require("dotenv").config();

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.23',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  networks: {
    mainnet_dev: {
      gas: 5000000,
      gasMultiplier: 2,
      url: process.env.MAINNET_DEV_URL,
      accounts: [process.env.PRIVATE_KEY ?? ''],
    },
    mainnet: {
      gas: 5000000,
      gasMultiplier: 2,
      url: process.env.MAINNET_URL,
      accounts: [process.env.PRIVATE_KEY ?? ''],
    },
    bsc_testnet: {
      gas: 5000000,
      gasMultiplier: 2,
      url: process.env.BSC_TESTNET_URL,
      accounts: [process.env.PRIVATE_KEY ?? ''],
      chainId: 97,
    },
    bsc_mainnet:{
      gas: 5000000,
      gasMultiplier: 2,
      url: process.env.BSC_MAIN,
      accounts: [process.env.PRIVATE_KEY ?? ''],
      chainId: 56,
    }
  },
  sourcify: {
    enabled: true
  },  
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY || process.env.BSCSCAN_API_KEY || "GGMUEVBJRJDKUD5623STS1QRPB7ZPFFIGU",
    customChains: [
      {
        network: "bsc",
        chainId: 56,
        urls: {
          apiURL: "https://api.etherscan.io/v2/api",
          browserURL: "https://bscscan.com"
        }
      },
      {
        network: "bscMainnet",
        chainId: 56,
        urls: {
          apiURL: "https://api.etherscan.io/v2/api",
          browserURL: "https://bscscan.com"
        }
      },
      {
        network: "bsc_mainnet",
        chainId: 56,
        urls: {
          apiURL: "https://api.etherscan.io/v2/api",
          browserURL: "https://bscscan.com"
        }
      },
      {
        network: "bscTestnet",
        chainId: 97,
        urls: {
          apiURL: "https://api.etherscan.io/v2/api",
          browserURL: "https://testnet.bscscan.com"
        }
      }
    ]
  },
};
