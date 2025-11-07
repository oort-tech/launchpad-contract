import { time, loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import hardhat from 'hardhat'
import { signAuthorization, createAuthorization } from './helper.js';
const { ethers } = hardhat
const { TypedDataEncoder, recoverAddress } = ethers;

let nonce = 1;

describe('Test Launchpad', function () {
  async function deployFixture() {

    const [deployer, owner, gov, fee, user1, user2, user3, user4, user5,] = await ethers.getSigners()

    // $TEST
    const testToken = await ethers.deployContract('TestToken', [owner.address])
    await testToken.waitForDeployment() // testToken.target;
    console.log("$TEST:", testToken.target)

    // WETH
    const woort = await ethers.deployContract('WETH')
    await woort.waitForDeployment()
    console.log("$OORT:", woort.target, "\n")


    const _owner_address = owner.address;
    const _fee_address = fee.address;
    const _fee_amount = ethers.parseEther("0.1");
    const _gov_address = gov.address;
    const _weth_address = woort.target;
    console.log('owner address           :', _owner_address);
    console.log('fee address             :', _fee_address);
    console.log('gov address             :', _gov_address);
    console.log('fee                     :', _fee_amount, "/", ethers.formatEther(_fee_amount), 'OORT');
    console.log('wort                    :', _weth_address);

    // deploy Main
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
    console.log("Lunchpad address        :", launchpad.target, "✅ \n");
    return {
      deployer, owner,
      gov, fee,
      user1,
      user2,
      user3,
      user4,
      user5,
      testToken,
      woort,
      launchpad,
    }
  }

  // test fundsRefund
  describe('Funds Refund', function () {
    it('gov can refund funds(OORT)', async function () {
      const { gov, owner, testToken, woort, launchpad } = await loadFixture(deployFixture);
      // owner creates a task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      // gov refunds funds
      const refundAmount = ethers.parseEther('0.5');

      const ownerBalanceBefore = await ethers.provider.getBalance(owner.address);

      // Task is not completed
      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, refundAmount)
      ).to.be.revertedWith('Task is not completed');

      // set task status to completed
      await launchpad.connect(gov).setTaskStatus(systemTaskId, 1, ethers.parseEther('0.168'));

      // Task is not using wrapcoin
      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, refundAmount)
      ).to.emit(launchpad, 'FundsRefund').withArgs(owner.address, woort.target, refundAmount, systemTaskId);

      // verify task status
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.status).to.equal(1); // TASK_STATUS_COMPLETED
      // verify owner received refund
      const ownerBalanceAfter = await ethers.provider.getBalance(owner.address);
      expect(ownerBalanceAfter - ownerBalanceBefore).to.equal(ethers.parseEther('0.668'));

    });


    it('gov can refund funds(ERC20 $TEST Token)', async function () {
      const { gov, owner, testToken, woort, launchpad } = await loadFixture(deployFixture);
      // owner creates a task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      await launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { value: feeAmount });
      // gov refunds funds
      const refundAmount = ethers.parseEther('0.5');

      const ownerBalanceBefore = await testToken.balanceOf(owner.address);

      // Task is not completed
      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, refundAmount)
      ).to.be.revertedWith('Task is not completed');

      // set task status to completed
      await launchpad.connect(gov).setTaskStatus(systemTaskId, 1, ethers.parseEther('0.168'));

      // Task is not using wrapcoin
      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, refundAmount)
      ).to.emit(launchpad, 'FundsRefund').withArgs(owner.address, testToken.target, refundAmount, systemTaskId);

      // verify task status
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.status).to.equal(1); // TASK_STATUS_COMPLETED
      // verify owner received refund
      const ownerBalanceAfter = await testToken.balanceOf(owner.address);
      expect(ownerBalanceAfter - ownerBalanceBefore).to.equal(ethers.parseEther('0.668'));
    });
  });


  describe('All methods', function () {
    it('methods', async function () {
      const { deployer, owner,
        gov, fee,
        user1,
        user2,
        user3,
        user4,
        user5,
        woort,
        launchpad, } = await loadFixture(deployFixture)
      const abiFile = "../artifacts/contracts/Launchpad.sol/Launchpad.json";
      const lunchpadInterface = launchpad.interface;
      // console.log("Lunchpad interface:", lunchpadInterface.format(abiFile.abi))
    })
  })

  describe('Authorized Withdraw Test', function () {
    it('debug: verify signature generation and validation', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);

      // Create task first
      // const systemTaskId = '7343512664913481728669574325383';
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // Generate authorization
      const amount = ethers.parseEther('0.1');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      // createAuthorization(user, token, amount, systemTaskId, deadline, nonce)
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      console.log('Authorization:', authorization);

      // Get domain separator from contract
      const domainSeparator = await launchpad.getDomainSeparator();
      console.log('Domain Separator:', domainSeparator);

      // Generate signature
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);
      console.log('Signature:', signature);

      // Use ethers' built-in EIP-712 verification
      const domain = {
        name: 'Lunchpad',
        version: '1',
        chainId: chainId,
        verifyingContract: contractAddress
      };

      const types = {
        WithdrawAuthorization: [
          { name: 'user', type: 'address' },
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint256' },
          { name: 'systemTaskId', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
          { name: 'nonce', type: 'uint256' }
        ]
      };

      // verifyMessage
      const digest = TypedDataEncoder.hash(domain, types, authorization);
      console.log('Built-in hash:', digest);

      const recovered = recoverAddress(digest, signature);
      console.log('Recovered:', recovered);
      console.log('Expected gov:', gov.address);
      console.log('Match:', recovered.toLowerCase() === gov.address.toLowerCase());


      // Try the actual withdrawal
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.emit(launchpad, 'AuthorizedWithdraw');
    });

    it('should allow authorizedWithdraw with valid EIP712 signature', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);
      // owner creates an ETH task and deposits 1 ETH
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      // gov first transfers the reward to launchpad
      // construct authorization
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      // construct authorization parameters
      const amount = ethers.parseEther('0.5');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);

      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);

      // user1 balance
      const user1BalanceBefore = await ethers.provider.getBalance(user1.address);

      // console.log(authorization, signature);      
      // user1 calls authorizedWithdraw
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.emit(launchpad, 'AuthorizedWithdraw');

      // verify user1 received the reward
      const user1BalanceAfter = await ethers.provider.getBalance(user1.address);
      expect(user1BalanceAfter - user1BalanceBefore).to.above(ethers.parseEther('0.49'));
      // authorization replay protection
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Nonce already used');
    });

    it('should allow authorizedWithdraw with valid EIP712 signature(ERC20$TEST Token)', async function () {
      const { owner, gov, user1, testToken, launchpad } = await loadFixture(deployFixture);

      // owner first approves and deposits to launchpad
      const totalReward = ethers.parseEther('100');
      const feeAmount = ethers.parseEther('0.1');
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      await launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { value: feeAmount });

      // construct authorization
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('10');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, testToken.target, amount, systemTaskId, deadline, myNonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);

      // user1 balance
      const user1BalanceBefore = await testToken.balanceOf(user1.address);

      // user1 calls authorizedWithdraw
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.emit(launchpad, 'AuthorizedWithdraw');

      // verify user1 received the reward
      const user1BalanceAfter = await testToken.balanceOf(user1.address);
      expect(user1BalanceAfter - user1BalanceBefore).to.equal(amount);

      // authorization replay protection
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Nonce already used');
    });

    it('should revert if signature is invalid', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('0.5');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      // use owner to sign (not gov)
      const signature = await signAuthorization(owner, contractAddress, chainId, authorization);
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Invalid signature');
    });
    it('should revert if expired', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('0.5');
      const deadline = Math.floor(Date.now() / 1000) - 100; // already expired
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Authorization expired');
    });

    it('should revert if withdrawal exceeds total reward amount', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('1.1'); // Exceeds total reward
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);

      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Exceeds total reward amount');
    });

    it('should revert if withdrawal exceeds remaining reward after batch transfer', async function () {
      const { owner, gov, user1, user2, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // First batch transfer 0.6 ETH
      await launchpad.connect(gov).batchTransfer(systemTaskId, [user2.address], [ethers.parseEther('0.6')]);

      // Try to withdraw 0.5 ETH (should fail as only 0.4 remaining)
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('0.5');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);

      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Exceeds total reward amount');
    });
  })

  describe('Task Test', function () {
    it('createTask (ETH)', async function () {
      const { owner, fee, gov, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      const value = totalReward + feeAmount;
      // expected fee received
      const feeBalanceBefore = await ethers.provider.getBalance(fee.address);
      // create task
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value })
      ).to.emit(launchpad, 'TaskCreated');
      // fee address receives fee
      const feeBalanceAfter = await ethers.provider.getBalance(fee.address);
      expect(feeBalanceAfter - feeBalanceBefore).to.equal(feeAmount);
      // verify task info
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.publisher).to.equal(owner.address);
      expect(task.rewardToken).to.equal(woort.target);
      expect(task.totalRewardAmount).to.equal(totalReward);
      expect(task.status).to.equal(0); // TASK_STATUS_ACTIVE
    });

    it('createTask (ERC20)', async function () {
      const { owner, fee, gov, testToken, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('100');
      const feeAmount = ethers.parseEther('0.1');
      // owner approves launchpad
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      // fee address balance
      const feeBalanceBefore = await ethers.provider.getBalance(fee.address);
      // create task
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { value: feeAmount })
      ).to.emit(launchpad, 'TaskCreated');
      // fee address receives fee
      const feeBalanceAfter = await ethers.provider.getBalance(fee.address);
      expect(feeBalanceAfter - feeBalanceBefore).to.equal(feeAmount);
      // verify task info
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.publisher).to.equal(owner.address);
      expect(task.rewardToken).to.equal(testToken.target);
      expect(task.totalRewardAmount).to.equal(totalReward);
      expect(task.status).to.equal(0); // TASK_STATUS_ACTIVE
    });

    it('createTask & batchTransfer', async function () {
      const { owner, gov, user1, user2, woort, launchpad } = await loadFixture(deployFixture);
      // owner creates an ETH task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('2');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      // gov batch transfers
      const recipients = [user1.address, user2.address];
      const amounts = [ethers.parseEther('0.5'), ethers.parseEther('1.5')];
      const user1BalanceBefore = await ethers.provider.getBalance(user1.address);
      const user2BalanceBefore = await ethers.provider.getBalance(user2.address);
      await expect(
        launchpad.connect(gov).batchTransfer(systemTaskId, recipients, amounts)
      ).to.not.be.reverted;
      // verify balances
      const user1BalanceAfter = await ethers.provider.getBalance(user1.address);
      const user2BalanceAfter = await ethers.provider.getBalance(user2.address);
      expect(user1BalanceAfter - user1BalanceBefore).to.equal(amounts[0]);
      expect(user2BalanceAfter - user2BalanceBefore).to.equal(amounts[1]);
    });

    it('createTask & batchTransfer (ERC20 $TEST Token)', async function () {
      const { owner, gov, user1, user2, testToken, launchpad } = await loadFixture(deployFixture);
      // owner creates an ERC20 task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('100');
      const feeAmount = ethers.parseEther('0.1');
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      await launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { value: feeAmount });
      // gov batch transfers
      const recipients = [user1.address, user2.address];
      const amounts = [ethers.parseEther('10'), ethers.parseEther('20')];
      const user1BalanceBefore = await testToken.balanceOf(user1.address);
      const user2BalanceBefore = await testToken.balanceOf(user2.address);
      await expect(
        launchpad.connect(gov).batchTransfer(systemTaskId, recipients, amounts)
      ).to.not.be.reverted;
      // verify balances
      const user1BalanceAfter = await testToken.balanceOf(user1.address);
      const user2BalanceAfter = await testToken.balanceOf(user2.address);
      expect(user1BalanceAfter - user1BalanceBefore).to.equal(amounts[0]);
      expect(user2BalanceAfter - user2BalanceBefore).to.equal(amounts[1]);
    });

    it('createTask & setTaskStatus', async function () {
      const { owner, gov, woort, launchpad } = await loadFixture(deployFixture);
      // owner creates an ETH task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });
      // gov sets task status to completed and refunds part of the reward
      const refundAmount = ethers.parseEther('0.4');
      const ownerBalanceBefore = await ethers.provider.getBalance(owner.address);
      await expect(
        launchpad.connect(gov).setTaskStatus(systemTaskId, 1, refundAmount)
      ).to.not.be.reverted;
      // verify task status
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.status).to.equal(1); // TASK_STATUS_COMPLETED
      // verify owner received refund
      const ownerBalanceAfter = await ethers.provider.getBalance(owner.address);
      expect(ownerBalanceAfter - ownerBalanceBefore).to.equal(refundAmount);
    });

    it('createTask & setTaskStatus (ERC20 $TEST Token)', async function () {
      const { owner, gov, testToken, launchpad } = await loadFixture(deployFixture);
      // owner creates an ERC20 task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('100');
      const feeAmount = ethers.parseEther('0.1');
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      await launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { value: feeAmount });
      // gov sets task status to completed and refunds part of the reward
      const refundAmount = ethers.parseEther('30');
      const ownerBalanceBefore = await testToken.balanceOf(owner.address);
      await expect(
        launchpad.connect(gov).setTaskStatus(systemTaskId, 1, refundAmount)
      ).to.not.be.reverted;
      // verify task status
      const taskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      const task = await launchpad._tasks(taskId);
      expect(task.status).to.equal(1); // TASK_STATUS_COMPLETED
      // verify owner received refund
      const ownerBalanceAfter = await testToken.balanceOf(owner.address);
      expect(ownerBalanceAfter - ownerBalanceBefore).to.equal(refundAmount);
    });

    it('should revert batchTransfer if exceeds total reward amount', async function () {
      const { owner, gov, user1, user2, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // Try to batch transfer more than total reward
      const recipients = [user1.address, user2.address];
      const amounts = [ethers.parseEther('0.6'), ethers.parseEther('0.6')]; // Total 1.2 > 1.0

      await expect(
        launchpad.connect(gov).batchTransfer(systemTaskId, recipients, amounts)
      ).to.be.revertedWith('Exceeds total reward amount');
    });

    it('should revert setTaskStatus if refund exceeds total reward amount', async function () {
      const { owner, gov, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // Try to refund more than total reward
      const refundAmount = ethers.parseEther('1.1'); // Exceeds total reward

      await expect(
        launchpad.connect(gov).setTaskStatus(systemTaskId, 1, refundAmount)
      ).to.be.revertedWith('Exceeds total reward amount');
    });

    it('should revert fundsRefund if exceeds total reward amount', async function () {
      const { owner, gov, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('1');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // Set task to completed first
      await launchpad.connect(gov).setTaskStatus(systemTaskId, 1, 0);

      // Try to refund more than total reward
      const refundAmount = ethers.parseEther('1.1'); // Exceeds total reward

      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, refundAmount)
      ).to.be.revertedWith('Exceeds total reward amount');
    });

    it('should track withdrawn amounts correctly across multiple operations', async function () {
      const { owner, gov, user1, user2, woort, launchpad } = await loadFixture(deployFixture);
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const totalReward = ethers.parseEther('2');
      const feeAmount = ethers.parseEther('0.1');
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { value: totalReward + feeAmount });

      // Batch transfer 0.8 ETH
      await launchpad.connect(gov).batchTransfer(systemTaskId, [user1.address], [ethers.parseEther('0.8')]);

      // Set task status with 0.5 ETH refund
      await launchpad.connect(gov).setTaskStatus(systemTaskId, 1, ethers.parseEther('0.5'));

      // Funds refund 0.3 ETH
      await launchpad.connect(gov).fundsRefund(systemTaskId, ethers.parseEther('0.3'));

      // Try to refund 0.5 ETH (should fail as total would be 2.1 > 2.0)
      await expect(
        launchpad.connect(gov).fundsRefund(systemTaskId, ethers.parseEther('0.5'))
      ).to.be.revertedWith('Exceeds total reward amount');

      // Verify tracking
      expect(await launchpad.taskRewardWithdrawn(systemTaskId)).to.equal(ethers.parseEther('1.3')); // 0.8 + 0.5
      expect(await launchpad.taskRefundWithdrawn(systemTaskId)).to.equal(ethers.parseEther('0.3'));
    });
  })

  describe('Functions: view and pure', function () {
    it('isNonceUsed returns correct value', async function () {
      const { owner, gov, user1, woort, launchpad } = await loadFixture(deployFixture);
      // First create the task
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');

      // construct authorization
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('0.1');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const myNonce = nonce++;
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, myNonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);
      // should be false before use
      expect(await launchpad.isNonceUsed(authorization.nonce)).to.equal(false);
      // should be true after use
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, ethers.parseEther('1'), { value: ethers.parseEther('1.1') });
      await launchpad.connect(user1).authorizedWithdraw(authorization, signature);
      expect(await launchpad.isNonceUsed(authorization.nonce)).to.equal(true);
    });
    it('getDomainSeparator returns a bytes32', async function () {
      const { launchpad } = await loadFixture(deployFixture);
      const sep = await launchpad.getDomainSeparator();
      expect(typeof sep).to.equal('string');
      expect(sep.length).to.equal(66); // 0x + 64 hex
    });
    // it('generateAuthId returns correct hash', async function () {
    //   const { launchpad, user1, woort } = await loadFixture(deployFixture);
    //   const amount = ethers.parseEther('1');
    //   const timestamp = 1234567890;
    //   const nonce = 42;
    //   const hash = await launchpad.generateAuthId(user1.address, woort.target, amount, timestamp, nonce);
    //   // should be bytes32
    //   expect(typeof hash).to.equal('string');
    //   expect(hash.length).to.equal(66);
    // });
  })

  describe('Limit Functions: For Owner', function () {
    it('setGov onlyOwner', async function () {
      const { owner, gov, user1, launchpad } = await loadFixture(deployFixture);
      // owner can set gov
      await expect(launchpad.connect(owner).setGov(user1.address)).to.not.be.reverted;
      expect(await launchpad.gov()).to.equal(user1.address);

      // non-owner cannot set gov
      await expect(
        launchpad.connect(gov).setGov(user1.address)
      ).to.be.revertedWithCustomError(launchpad, "OwnableUnauthorizedAccount").withArgs(gov.address);
    });
  })

  describe('Limit Functions: For Gov', function () {
    it('setFeeCollector onlyGov', async function () {
      const { gov, owner, user1, launchpad } = await loadFixture(deployFixture);
      // gov can set feeCollector
      await expect(launchpad.connect(gov).setFeeCollector(user1.address)).to.not.be.reverted;
      expect(await launchpad._feeCollector()).to.equal(user1.address);
      // non-gov cannot set feeCollector
      await expect(launchpad.connect(owner).setFeeCollector(user1.address)).to.be.revertedWith('Only gov can call this function');
    });
    it('setFeeAmount onlyGov', async function () {
      const { gov, owner, launchpad } = await loadFixture(deployFixture);
      const newFee = ethers.parseEther('0.5');
      await expect(launchpad.connect(gov).setFeeAmount(newFee)).to.emit(launchpad, 'FeeAmountUpdated');
      expect(await launchpad._feeAmount()).to.equal(newFee);
      // non-gov cannot set feeAmount
      await expect(launchpad.connect(owner).setFeeAmount(newFee)).to.be.revertedWith('Only gov can call this function');
    });
  })

  describe('Emergency Exit', function () {
    it('emergencyExitForNative: owner can withdraw ETH, non-owner cannot', async function () {
      const { owner, user1, launchpad } = await loadFixture(deployFixture);
      // owner deposits 1 ETH to contract
      await owner.sendTransaction({ to: launchpad.target, value: ethers.parseEther('1') });
      const balanceBefore = await ethers.provider.getBalance(owner.address);
      // owner withdraws
      await expect(
        launchpad.connect(owner).emergencyExitForNative(owner.address)
      ).to.not.be.reverted;
      // owner balance increases (ignoring gas)
      const balanceAfter = await ethers.provider.getBalance(owner.address);
      expect(balanceAfter).to.be.above(balanceBefore);
      // non-owner calls
      await expect(
        launchpad.connect(user1).emergencyExitForNative(user1.address)
      ).to.be.revertedWithCustomError(launchpad, "OwnableUnauthorizedAccount").withArgs(user1.address);
    });

    it('emergencyExitForToken: owner can withdraw ERC20, non-owner cannot', async function () {
      const { owner, user1, testToken, launchpad } = await loadFixture(deployFixture);
      // owner first deposits 100 TEST to launchpad
      await testToken.connect(owner).transfer(launchpad.target, ethers.parseEther('100'));
      const balanceBefore = await testToken.balanceOf(owner.address);
      // owner withdraws
      await expect(
        launchpad.connect(owner).emergencyExitForToken(testToken.target, owner.address)
      ).to.not.be.reverted;
      // owner balance increases
      const balanceAfter = await testToken.balanceOf(owner.address);
      expect(balanceAfter - balanceBefore).to.equal(ethers.parseEther('100'));
      // non-owner calls
      await expect(
        launchpad.connect(user1).emergencyExitForToken(testToken.target, user1.address)
      ).to.be.revertedWithCustomError(launchpad, "OwnableUnauthorizedAccount").withArgs(user1.address);
    });
  })


  describe(`Fallback's Verification`, function () {
    it('🥷 should invoke the fallback()', async function () {
      const { deployer, owner, user4, launchpad } = await loadFixture(deployFixture);
      await expect(user4.sendTransaction({
        to: launchpad.target,
        data: "0xdf"
      }))
        .to.emit(launchpad, "UnknownError").withArgs(user4.address, "0xdf");
    })
  })

  describe('Working Status', function () {
    it('gov can setWorkingStatus and emit event, non-gov cannot', async function () {
      const { gov, owner, launchpad } = await loadFixture(deployFixture);
      // initial value is true
      expect(await launchpad.isWorking()).to.equal(true);
      // gov can toggle
      await expect(
        launchpad.connect(gov).setWorkingStatus(false)
      ).to.emit(launchpad, 'SetWorkingStatus').withArgs(true, false);
      expect(await launchpad.isWorking()).to.equal(false);
      // toggle back to true
      await expect(
        launchpad.connect(gov).setWorkingStatus(true)
      ).to.emit(launchpad, 'SetWorkingStatus').withArgs(false, true);
      expect(await launchpad.isWorking()).to.equal(true);
      // non-gov cannot operate
      await expect(
        launchpad.connect(owner).setWorkingStatus(false)
      ).to.be.revertedWith('Only gov can call this function');
    });

    it('when isWorking is false, all main functions are paused', async function () {
      const { owner, gov, user1, user2, testToken, woort, launchpad } = await loadFixture(deployFixture);
      // gov pauses
      await launchpad.connect(gov).setWorkingStatus(false);
      // createTask
      await expect(
        launchpad.connect(owner).createTask(ethers.toBigInt('7343512664913481728669574325383'), woort.target, ethers.parseEther('1'), { value: ethers.parseEther('1.1') })
      ).to.be.revertedWith('Pause state');
      // ERC20 createTask
      await testToken.connect(owner).approve(launchpad.target, ethers.parseEther('10'));
      await expect(
        launchpad.connect(owner).createTask(ethers.toBigInt('7343512664913481728669574325399'), testToken.target, ethers.parseEther('10'), { value: ethers.parseEther('0.1') })
      ).to.be.revertedWith('Pause state');

      // batchTransfer
      await expect(
        launchpad.connect(gov).batchTransfer(ethers.toBigInt('7343512664913481728669574325399'), [user1.address], [1])
      ).to.be.revertedWith('Pause state');

      // setTaskStatus
      await expect(
        launchpad.connect(gov).setTaskStatus(ethers.toBigInt('7343512664913481728669574325399'), 1, 1)
      ).to.be.revertedWith('Pause state');

      // authorizedWithdraw
      const chainId = (await ethers.provider.getNetwork()).chainId;
      const contractAddress = launchpad.target;
      const amount = ethers.parseEther('0.1');
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      const systemTaskId = ethers.toBigInt('7343512664913481728669574325383');
      const authorization = createAuthorization(user1.address, woort.target, amount, systemTaskId, deadline, nonce);
      const signature = await signAuthorization(gov, contractAddress, chainId, authorization);
      await expect(
        launchpad.connect(user1).authorizedWithdraw(authorization, signature)
      ).to.be.revertedWith('Pause state');

    });
  });

  describe('System Task ID Uniqueness Tests', function () {
    it('should allow creating task with unique systemTaskId', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('12345678901234567890123456789012');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // First task should succeed
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.emit(launchpad, 'TaskCreated');
    });

    it('should reject creating task with duplicate systemTaskId', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('12345678901234567890123456789013');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // First task should succeed
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
        value: totalReward + feeAmount 
      });
      
      // Second task with same systemTaskId should fail
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.be.revertedWith('System task ID already used');
    });

    it('should reject creating task with duplicate systemTaskId (ERC20 token)', async function () {
      const { launchpad, owner, testToken } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('12345678901234567890123456789014');
      const totalReward = ethers.parseEther('10');
      const feeAmount = await launchpad._feeAmount();
      
      // Approve tokens first
      await testToken.connect(owner).approve(launchpad.target, totalReward);
      
      // First task should succeed
      await launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { 
        value: feeAmount 
      });
      
      // Second task with same systemTaskId should fail
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, testToken.target, totalReward, { 
          value: feeAmount 
        })
      ).to.be.revertedWith('System task ID already used');
    });

    it('should allow creating task with different systemTaskId after previous task', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId1 = ethers.toBigInt('12345678901234567890123456789015');
      const systemTaskId2 = ethers.toBigInt('12345678901234567890123456789016');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // First task should succeed
      await launchpad.connect(owner).createTask(systemTaskId1, woort.target, totalReward, { 
        value: totalReward + feeAmount 
      });
      
      // Second task with different systemTaskId should succeed
      await expect(
        launchpad.connect(owner).createTask(systemTaskId2, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.emit(launchpad, 'TaskCreated');
    });

    it('should correctly map systemTaskId to taskId', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('12345678901234567890123456789017');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // Create task
      const tx = await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
        value: totalReward + feeAmount 
      });
      const receipt = await tx.wait();
      
      // Get the task ID from the event
      const taskCreatedEvent = receipt.logs.find(log => {
        try {
          const parsed = launchpad.interface.parseLog(log);
          return parsed && parsed.name === 'TaskCreated';
        } catch {
          return false;
        }
      });
      
      const parsed = launchpad.interface.parseLog(taskCreatedEvent);
      const taskId = parsed.args.taskId;
      
      // Check that the mapping is correct
      const mappedTaskId = await launchpad._taskSystemIdToTaskId(systemTaskId);
      expect(mappedTaskId).to.equal(taskId);
    });

    it('should handle large systemTaskId values', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('9999999999999999999999999999999999999999999999999999999999999999');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // Should succeed with large systemTaskId
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.emit(launchpad, 'TaskCreated');
    });

    it('should handle zero systemTaskId (should fail)', async function () {
      const { launchpad, owner, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = 0n; // Zero systemTaskId
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // Should fail with zero systemTaskId
      await expect(
        launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.be.revertedWith('System task ID must be greater than 0');
    });

    it('should maintain systemTaskId uniqueness across different users', async function () {
      const { launchpad, owner, user1, woort } = await loadFixture(deployFixture);
      
      const systemTaskId = ethers.toBigInt('12345678901234567890123456789018');
      const totalReward = ethers.parseEther('1');
      const feeAmount = await launchpad._feeAmount();
      
      // First user creates task
      await launchpad.connect(owner).createTask(systemTaskId, woort.target, totalReward, { 
        value: totalReward + feeAmount 
      });
      
      // Second user tries to create task with same systemTaskId should fail
      await expect(
        launchpad.connect(user1).createTask(systemTaskId, woort.target, totalReward, { 
          value: totalReward + feeAmount 
        })
      ).to.be.revertedWith('System task ID already used');
    });
  });


})
