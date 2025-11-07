// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import '@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol';
import '@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol';
import '@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol';
import '@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol';
import '@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol';
import '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import '@openzeppelin/contracts/utils/cryptography/ECDSA.sol';

interface IWrapCoin {
    function deposit() external payable;

    function withdraw(uint256) external;

    function balanceOf(address account) external view returns (uint256);
}

/// @title Contract for Lunchpad
/// @author Oort Team
contract Launchpad is Initializable, OwnableUpgradeable, UUPSUpgradeable, EIP712Upgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;

    // ======================== Struct ========================
    // Task structure
    struct Task {
        address publisher; // Task publisher
        address rewardToken; // Reward token address
        uint256 totalRewardAmount; // Total reward amount
        uint256 systemTaskId; // System task ID
        uint8 status; // Task status
    }

    // Authorization withdrawal structure
    struct WithdrawAuthorization {
        address user; // Authorized user
        address token; // Token address
        uint256 amount; // Authorized amount
        uint256 systemTaskId; // System task ID
        uint256 deadline; // Authorization expiration time
        uint256 nonce; // Nonce
    }

    // ======================== Variables ========================
    // Task status constants
    uint8 public constant TASK_STATUS_ACTIVE = 0;
    uint8 public constant TASK_STATUS_COMPLETED = 1;

    // Gov account
    address public gov;
    address public wrapcoin;

    // Working status
    bool public isWorking;

    mapping(uint256 => bool) public isNonceUsed; // Mapping of nonce to used status
    mapping(uint256 => uint256) public taskRewardWithdrawn; // Mapping from systemTaskId to total withdrawn amount
    mapping(uint256 => uint256) public taskRefundWithdrawn; // Mapping from systemTaskId to total refund amount
    bytes32 private constant WITHDRAW_AUTHORIZATION_TYPEHASH = keccak256('WithdrawAuthorization(address user,address token,uint256 amount,uint256 systemTaskId,uint256 deadline,uint256 nonce)');

    // Global variables
    uint256 public _taskCounter; // Task counter
    mapping(uint256 => Task) public _tasks; // Mapping from task ID to task
    mapping(uint256 => uint256) public _taskSystemIdToTaskId; // Mapping from system task ID to task ID
    address public _feeCollector; // Fee collector address
    uint256 public _feeAmount; // Fee amount

    // ======================== Events ========================
    event TaskCreated(uint256 indexed taskId, address indexed publisher, uint256 systemTaskId, address rewardToken, uint256 totalReward, uint256 fee);
    event FeeAmountUpdated(uint256 oldFeeAmount, uint256 newFeeAmount);
    event AuthorizedWithdraw(address indexed user, address indexed token, uint256 amount, uint256 systemTaskId, uint256 nonce);
    event SetWorkingStatus(bool old_status, bool new_status);
    event FundsRefund(address indexed user, address indexed token, uint256 amount, uint256 systemTaskId);
    event UnknownError(address caller, bytes data);

    // ======================== Constructor ========================
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address initialOwner, address feeCollector, uint256 feeAmount, address _gov, address _wrapcoin) public initializer {
        require(initialOwner != address(0), 'Initial owner cannot be zero address');
        require(feeCollector != address(0), 'Fee collector cannot be zero address');
        require(_gov != address(0), 'Gov cannot be zero address');
        require(_wrapcoin != address(0), 'Wrapcoin cannot be zero address');

        __Ownable_init(initialOwner);
        __UUPSUpgradeable_init();
        __EIP712_init('Lunchpad', '1');
        __ReentrancyGuard_init();
        _feeCollector = feeCollector;
        _feeAmount = feeAmount;
        gov = _gov;
        wrapcoin = _wrapcoin;
        isWorking = true;
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}

    // ======================== MODIFIER ========================
    modifier onlyGov() {
        require(msg.sender == gov, 'Only gov can call this function');
        _;
    }

    // ======================== Emergency Exit ========================
    function emergencyExitForNative(address receiver) public onlyOwner {
        (bool success, ) = receiver.call{ value: address(this).balance }('');
        require(success, 'escape failed');
    }

    function emergencyExitForToken(address token_address, address receiver) public onlyOwner {
        IERC20 tokenContract = IERC20(token_address);
        uint256 balance = tokenContract.balanceOf(address(this));
        tokenContract.safeTransfer(receiver, balance);
    }

    // ======================== Limit Functions: For Owner ========================
    function setGov(address _gov) external onlyOwner {
        gov = _gov;
    }

    // ======================== Limit Functions: For Gov   ========================
    function setWorkingStatus(bool new_status) public onlyGov {
        if (isWorking == new_status) return;
        emit SetWorkingStatus(isWorking, new_status);
        isWorking = new_status;
    }

    function setFeeCollector(address newFeeCollector) external onlyGov {
        require(newFeeCollector != address(0), 'Fee collector cannot be zero address');
        _feeCollector = newFeeCollector;
    }

    function setFeeAmount(uint256 newFeeAmount) external onlyGov {
        uint256 oldFeeAmount = _feeAmount;
        _feeAmount = newFeeAmount;
        emit FeeAmountUpdated(oldFeeAmount, newFeeAmount);
    }

    // Batch transfer
    function batchTransfer(uint256 systemTaskId, address[] calldata recipients, uint256[] calldata amounts) external onlyGov nonReentrant {
        require(isWorking, 'Pause state');
        require(recipients.length == amounts.length, 'Recipients and amounts must have the same length');
        require(recipients.length > 0, 'Empty recipients array');
        require(recipients.length <= 100, 'Too many recipients'); // Gas limit protection

        uint256 taskId = _taskSystemIdToTaskId[systemTaskId];
        require(taskId != 0, 'Task not found');

        uint256 totalAmount = 0;
        for (uint256 i = 0; i < amounts.length; i++) {
            require(amounts[i] > 0, 'Amount must be greater than 0');
            totalAmount += amounts[i];
        }

        // Check if the batch transfer would exceed the total reward amount
        uint256 currentWithdrawn = taskRewardWithdrawn[systemTaskId];
        uint256 currentRefunded = taskRefundWithdrawn[systemTaskId];
        require(currentWithdrawn + currentRefunded + totalAmount <= _tasks[taskId].totalRewardAmount, 'Exceeds total reward amount');

        // Update withdrawn amount for this task
        taskRewardWithdrawn[systemTaskId] = currentWithdrawn + totalAmount;

        for (uint256 i = 0; i < recipients.length; i++) {
            require(recipients[i] != address(0), 'Invalid recipient address');

            if (_tasks[taskId].rewardToken == wrapcoin) {
                IWrapCoin(wrapcoin).withdraw(amounts[i]);
                (bool success, ) = recipients[i].call{ value: amounts[i] }('');
                require(success, 'Transfer failed');
            } else {
                IERC20(_tasks[taskId].rewardToken).safeTransfer(recipients[i], amounts[i]);
            }
        }
    }

    // Modify task status
    function setTaskStatus(uint256 systemTaskId, uint8 status, uint256 amount) external onlyGov nonReentrant {
        require(isWorking, 'Pause state');
        require(status == TASK_STATUS_ACTIVE || status == TASK_STATUS_COMPLETED, 'Invalid status');

        uint256 taskId = _taskSystemIdToTaskId[systemTaskId];
        require(taskId != 0, 'Task not found');

        _tasks[taskId].status = status;

        if (status == TASK_STATUS_COMPLETED && amount > 0) {
            // Check if the amount would exceed the total reward amount
            uint256 currentWithdrawn = taskRewardWithdrawn[systemTaskId];
            uint256 currentRefunded = taskRefundWithdrawn[systemTaskId];
            require(currentWithdrawn + currentRefunded + amount <= _tasks[taskId].totalRewardAmount, 'Exceeds total reward amount');

            // Update withdrawn amount for this task
            taskRewardWithdrawn[systemTaskId] = currentWithdrawn + amount;

            if (_tasks[taskId].rewardToken == wrapcoin) {
                IWrapCoin(wrapcoin).withdraw(amount);
                (bool success, ) = _tasks[taskId].publisher.call{ value: amount }('');
                require(success, 'Transfer failed');
            } else {
                IERC20(_tasks[taskId].rewardToken).safeTransfer(_tasks[taskId].publisher, amount);
            }
        }
    }

    // Refund funds to publisher
    function fundsRefund(uint256 systemTaskId, uint256 amount) external onlyGov nonReentrant {
        require(amount > 0, 'Amount must be greater than 0');

        uint256 taskId = _taskSystemIdToTaskId[systemTaskId];
        require(taskId != 0, 'Task not found');
        require(_tasks[taskId].status == TASK_STATUS_COMPLETED, 'Task is not completed');

        // Check if the refund would exceed the total reward amount for this task
        uint256 currentWithdrawn = taskRewardWithdrawn[systemTaskId];
        uint256 currentRefunded = taskRefundWithdrawn[systemTaskId];
        require(currentWithdrawn + currentRefunded + amount <= _tasks[taskId].totalRewardAmount, 'Exceeds total reward amount');

        // Update refund amount for this task
        taskRefundWithdrawn[systemTaskId] = currentRefunded + amount;

        if (_tasks[taskId].rewardToken == wrapcoin) {
            IWrapCoin(wrapcoin).withdraw(amount);
            (bool success, ) = _tasks[taskId].publisher.call{ value: amount }('');
            require(success, 'Transfer failed');
        } else {
            IERC20(_tasks[taskId].rewardToken).safeTransfer(_tasks[taskId].publisher, amount);
        }
        emit FundsRefund(_tasks[taskId].publisher, _tasks[taskId].rewardToken, amount, systemTaskId);
    }

    // ======================== Functions   ========================
    function createTask(uint256 systemTaskId, address rewardToken, uint256 totalRewardAmount) external payable returns (uint256) {
        require(isWorking, 'Pause state');
        require(systemTaskId > 0, 'System task ID must be greater than 0');
        require(rewardToken != address(0), 'Invalid token address');
        require(totalRewardAmount > 0, 'Reward amount must be greater than 0');
        require(_taskSystemIdToTaskId[systemTaskId] == 0, 'System task ID already used');

        // First transfer tokens to contract
        if (rewardToken == wrapcoin) {
            require(msg.value == totalRewardAmount + _feeAmount, 'Invalid amount');
            // Contract calls deposit itself to convert ETH to wrapped coin
            try IWrapCoin(wrapcoin).deposit{ value: totalRewardAmount }() {
                // Successfully executed
            } catch {
                revert('Deposit failed');
            }
        } else {
            require(msg.value == _feeAmount, 'Fee amount must be equal to the set fee amount');
            IERC20(rewardToken).safeTransferFrom(msg.sender, address(this), totalRewardAmount);
        }

        // Collect task creation fee
        (bool success, ) = _feeCollector.call{ value: _feeAmount }('');
        require(success, 'Transfer failed');

        uint256 taskId = ++_taskCounter;
        Task storage task = _tasks[taskId];
        task.publisher = msg.sender;
        task.systemTaskId = systemTaskId;
        task.rewardToken = rewardToken;
        task.totalRewardAmount = totalRewardAmount;
        task.status = TASK_STATUS_ACTIVE;
        _taskSystemIdToTaskId[systemTaskId] = taskId;

        emit TaskCreated(taskId, msg.sender, systemTaskId, rewardToken, totalRewardAmount, msg.value);
        return taskId;
    }

    /**
     * @dev Authorized withdrawal - users call this method to withdraw gov-authorized tokens
     * @param authorization Authorization information
     * @param signature Signature from gov account
     */
    function authorizedWithdraw(WithdrawAuthorization calldata authorization, bytes calldata signature) external nonReentrant {
        require(isWorking, 'Pause state');
        require(authorization.user == msg.sender, 'Unauthorized user');
        require(authorization.deadline >= block.timestamp, 'Authorization expired');
        require(isNonceUsed[authorization.nonce] == false, 'Nonce already used');
        require(authorization.amount > 0, 'Amount must be greater than 0');

        // Verify signature
        bytes32 structHash = keccak256(abi.encode(WITHDRAW_AUTHORIZATION_TYPEHASH, authorization.user, authorization.token, authorization.amount, authorization.systemTaskId, authorization.deadline, authorization.nonce));
        bytes32 hash = _hashTypedDataV4(structHash);
        address signer = hash.recover(signature);
        require(signer == gov, 'Invalid signature');

        // Verify task exists and check reward limits
        uint256 taskId = _taskSystemIdToTaskId[authorization.systemTaskId];
        require(taskId != 0, 'Task not found');
        require(_tasks[taskId].rewardToken == authorization.token, 'Token mismatch');

        // Check if the withdrawal would exceed the total reward amount for this task
        uint256 currentWithdrawn = taskRewardWithdrawn[authorization.systemTaskId];
        uint256 currentRefunded = taskRefundWithdrawn[authorization.systemTaskId];
        require(currentWithdrawn + currentRefunded + authorization.amount <= _tasks[taskId].totalRewardAmount, 'Exceeds total reward amount');

        // Mark nonce as used
        isNonceUsed[authorization.nonce] = true;

        // Update withdrawn amount for this task
        taskRewardWithdrawn[authorization.systemTaskId] = currentWithdrawn + authorization.amount;

        // Execute transfer
        if (authorization.token == wrapcoin) {
            IWrapCoin wcoin = IWrapCoin(wrapcoin);
            uint256 currentBalance = wcoin.balanceOf(address(this));
            require(currentBalance >= authorization.amount, 'WOORT: insufficient balance');

            wcoin.withdraw(authorization.amount);
            (bool success, ) = authorization.user.call{ value: authorization.amount }('');
            require(success, 'Transfer failed');
        } else {
            IERC20(authorization.token).safeTransfer(authorization.user, authorization.amount);
        }

        emit AuthorizedWithdraw(authorization.user, authorization.token, authorization.amount, authorization.systemTaskId, authorization.nonce);
    }

    // ======================== Functions: view and pure ========================
    // Get domain separator for offline signing
    function getDomainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function getTypeHash() public pure returns (bytes32) {
        return WITHDRAW_AUTHORIZATION_TYPEHASH;
    }

    // ======================== Receive ========================
    receive() external payable {}

    fallback() external {
        emit UnknownError(msg.sender, msg.data);
    }

    // Storage gap for upgradeability
    uint256[50] private __gap;
}
