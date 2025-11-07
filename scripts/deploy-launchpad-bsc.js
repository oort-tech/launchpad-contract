const hre = require("hardhat");
const { ethers } = require("hardhat");

// ************ Settings ************
// current network info
console.log('\n ============ BASIC  INFO ============')
console.log('✅ Current Network   :', hre.network.name)
console.log('   Network Url       :', hre.network.config.url || 'hardhat temp network')

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("deployer address        :", deployer.address);

  const _owner_address = '0x07e2f006e078A8c69b932C743596C7f440175739';
  const _fee_address = "0xF189e0a26Bb836636A0BD96cec4591d96ed88D8D";
  const _fee_amount = ethers.parseEther("0.005");
  const _gov_address = "0xF189e0a26Bb836636A0BD96cec4591d96ed88D8D";
  const _weth_address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
  console.log('owner address           :', _owner_address);
  console.log('fee address             :', _fee_address);
  console.log('gov address             :', _gov_address);
  console.log('fee                     :', _fee_amount, "/", ethers.formatEther(_fee_amount), 'BNB');
  console.log('wort                    :', _weth_address);

  // Deploy
  const Launchpad = await ethers.getContractFactory("Launchpad");
  const launchpad = await upgrades.deployProxy(Launchpad,
    [_owner_address, _fee_address, _fee_amount, _gov_address, _weth_address],
    {
      initializer: "initialize",
      unsafeAllow: ['constructor'],
      kind: 'uups'
    }
  );
  await launchpad.waitForDeployment()


  console.log('\n ------------ DEPLOY  INFO ------------')
  console.log("Lunchpad address        :", launchpad.target, "✅");
  console.log(' ============ DEPLOY  END ============ \n')

}

// Handle errors
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}); 