# Launchpad Contract Documentation

## Contract address

For Test

```
 ============ BASIC  INFO ============
✅ Current Network   : mainnet_dev
   Network Url       : https://dev-rpc.oortech.com
deployer address        : 0xBB83214561E9690ff36639299494726944AA30Fc
owner address           : 0xBB83214561E9690ff36639299494726944AA30Fc
fee address             : 0xE3640e755EC944bec02EA114a0E2D0B2961A3Bd1
gov address             : 0xE3640e755EC944bec02EA114a0E2D0B2961A3Bd1
fee                     : 100000000000000000n / 0.1 OORT
wort                    : 0x0AF849af1BA294029Bc816CCB73d4bA50b61A554

 ------------ DEPLOY  INFO ------------
Lunchpad address        : 0xF4A2dBE9e85cf4a27e8717340Ba6FdCa40F2D567 ✅
 ============ DEPLOY  END ============ 
```

## Contract Overview

Launchpad is an upgradable contract that supports task publishing, reward distribution, authorized withdrawal, batch transfer, emergency exit, and permission management. It supports OORT and ERC20 assets.

---

## Deployment Parameters
- `address initialOwner`: Contract owner
- `address feeCollector`: Fee collection address
- `uint256 feeAmount`: Fee required for each task creation
- `address _gov`: Governance account address, some sensitive operations can only be executed by gov
- `address _wrapcoin`: WOORT contract address, required for OORT-related operations

---

## Main Structs

### Task
| Field             | Type    | Description                              |
| :--------------- | :------ | :--------------------------------------- |
| publisher        | address | Task publisher                           |
| rewardToken      | address | Reward token address (use wrapcoin address for OORT) |
| totalRewardAmount| uint256 | Total reward amount                      |
| systemTaskId     | uint256  | System task ID (unique)                  |
| status           | uint8   | Task status (0=Active, 1=Completed)      |

### WithdrawAuthorization
| Field    | Type    | Description                |
| :------- | :------ | :------------------------- |
| user     | address | Authorized user            |
| token    | address | Token address              |
| amount   | uint256 | Withdrawal amount          |
| systemTaskId | uint256 | System task ID (unique)  |
| deadline | uint256 | Authorization expiration timestamp |
| nonce | uint256 | nonce (unique) |

---

## View/Pure Methods
- `TASK_STATUS_ACTIVE() returns (uint8)`: Returns 0 (Active)
- `TASK_STATUS_COMPLETED() returns (uint8)`: Returns 1 (Completed)
- `_feeAmount() returns (uint256)`: Task creation fee
- `_feeCollector() returns (address)`: Fee collection address
- `_taskCounter() returns (uint256)`: Task counter
- `gov() returns (address)`: Governance account address
- `owner() returns (address)`: Owner address
- `wrapcoin() returns (address)`: WOORT address
- `_taskSystemIdToTaskId(string) returns (uint256)`: Mapping from system task ID to task ID
- `_tasks(uint256) returns (Task)`: Query task details by task ID
- `isNonceUsed(nonce) returns (bool)`: nonce status
- `getDomainSeparator() returns (bytes32)`: EIP712 domain separator
- `isWorking() returns (bool)`: Whether the contract is working
- `taskRewardWithdrawn(systemTaskId) returns (uint256)`: total reward
- `taskRefundWithdrawn(systemTaskId) returns (uint256)`: total refund

---

## Management and Operation Methods

### Task Related
- `createTask(uint256 systemTaskId, address rewardToken, uint256 totalRewardAmount) payable returns (uint256)`
  - Create a task, deposit rewards, collect fees, and return the task ID
  - OORT task: msg.value = totalRewardAmount + _feeAmount
  - ERC20 task: msg.value = _feeAmount, requires prior approve
- `batchTransfer(uint256 systemTaskId, address[] recipients, uint256[] amounts)`
  - gov distributes rewards in batch
- `setTaskStatus(uint256 systemTaskId, uint8 status, uint256 amount)`
  - gov changes task status, if status=1 and amount>0, refund part of the reward
- `fundsRefund(uint256 systemTaskId, uint256 amount)`
  - gov funds refund (status must be 1)

### Authorized Withdrawal
- `authorizedWithdraw((address user, address token, uint256 amount, bytes32 systemTaskId, uint256 deadline, uint256 nonce) authorization, bytes signature)`
  - User withdraws rewards (OORT/ERC20) with gov's authorized signature, each systemTaskId can only be used once

### Emergency Exit
- `emergencyExitForNative(address receiver)`
  - owner withdraws all OORT from the contract in emergency
- `emergencyExitForToken(address token, address receiver)`
  - owner withdraws all specified ERC20 from the contract in emergency

### Permission Management
- `setGov(address _gov)`: owner sets gov
- `setWorkingStatus(bool new_status)`: gov toggles contract working status
- `setFeeCollector(address newFeeCollector)`: gov sets fee collection address
- `setFeeAmount(uint256 newFeeAmount)`: gov sets fee amount

---

## Events
- `TaskCreated(uint256 indexed taskId, address indexed publisher, uint256 systemTaskId, address rewardToken, uint256 totalReward, uint256 fee)`: Task created
- `FeeAmountUpdated(uint256 oldFeeAmount, uint256 newFeeAmount)`: Fee amount updated
- `AuthorizedWithdraw(address indexed user, address indexed token, uint256 amount, uint256 systemTaskId, uint256 nonce)`: Authorized withdrawal
- `SetWorkingStatus(bool old_status, bool new_status)`: Contract working status changed
- `UnknownError(address caller, bytes data)`: Fallback called
- `OwnershipTransferred(address indexed previousOwner, address indexed newOwner)`: Owner changed
- `FundsRefund(address indexed user, address indexed token, uint256 amount, uint256 systemTaskId)`: Funds Refund

---

## Typical Call Flow
1. owner initializes the contract, sets gov, feeCollector, wrapcoin, and other parameters
2. Manage parameters via setFeeAmount/setFeeCollector/setGov
3. owner can withdraw contract assets at any time in emergency (emergencyExitForNative/emergencyExitForToken)
4. Users create tasks and deposit rewards via createTask
5. gov distributes rewards or changes task status via batchTransfer/setTaskStatus
6. Users withdraw rewards with gov's authorized signature via authorizedWithdraw
7. gov can pause/resume the main contract flow at any time (setWorkingStatus)

---

## Common Error Reasons Quick Reference
- "Pause state": Contract is paused by gov
- "Only gov can call this function": Non-gov calls a gov-only method
- OwnableUnauthorizedAccount: Non-owner calls an owner-only method
- "Transfer failed": OORT/ERC20 transfer failed
- "Invalid signature": EIP712 authorization signature invalid
- "Authorization expired": Authorization expired
- "Authorization already used": Authorization already used
- "WOORT: insufficient balance": Insufficient WOORT balance
- "Task not found": Task does not exist
- "Recipients and amounts must have the same length": Batch distribution parameter lengths do not match
- "Fee collector cannot be zero address": feeCollector is zero address
- "Reward amount must be greater than 0": Reward is zero
- "Invalid token address": Token is zero address
- "System task ID must be not empty": Task ID is empty
- "Deposit failed": WOORT deposit failed