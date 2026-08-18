// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title Solcoin Native Validator Staking & Reward Pool
 * @notice Official Solcoin Mainnet (Chain ID: 7788) Staking Protocol
 */
contract SolcoinStaking {
    string public constant network = "Solcoin Mainnet";
    uint256 public constant MINIMUM_STAKE = 1000 ether; // 1,000 SOLC
    uint256 public constant ANNUAL_REWARD_RATE_BPS = 850; // 8.5% APY

    struct StakeInfo {
        uint256 amount;
        uint256 timestamp;
        uint256 unclaimedRewards;
    }

    mapping(address => StakeInfo) public stakes;
    uint256 public totalStaked;

    event Staked(address indexed validator, uint256 amount, uint256 timestamp);
    event Withdrawn(address indexed validator, uint256 amount, uint256 reward);
    event RewardClaimed(address indexed validator, uint256 reward);

    receive() external payable {
        stake();
    }

    function stake() public payable {
        require(msg.value >= MINIMUM_STAKE, "Amount below minimum stake requirement (1,000 SOLC)");
        
        StakeInfo storage info = stakes[msg.sender];
        if (info.amount > 0) {
            info.unclaimedRewards += calculateRewards(msg.sender);
        }

        info.amount += msg.value;
        info.timestamp = block.timestamp;
        totalStaked += msg.value;

        emit Staked(msg.sender, msg.value, block.timestamp);
    }

    function calculateRewards(address account) public view returns (uint256) {
        StakeInfo memory info = stakes[account];
        if (info.amount == 0) return 0;
        
        uint256 duration = block.timestamp - info.timestamp;
        uint256 reward = (info.amount * ANNUAL_REWARD_RATE_BPS * duration) / (365 days * 10000);
        return reward;
    }

    function claimRewards() external {
        StakeInfo storage info = stakes[msg.sender];
        require(info.amount > 0, "No active stake");

        uint256 rewards = calculateRewards(msg.sender) + info.unclaimedRewards;
        require(rewards > 0, "No rewards to claim");

        info.unclaimedRewards = 0;
        info.timestamp = block.timestamp;

        (bool success, ) = msg.sender.call{value: rewards}("");
        require(success, "Transfer failed");

        emit RewardClaimed(msg.sender, rewards);
    }

    function withdraw(uint256 amount) external {
        StakeInfo storage info = stakes[msg.sender];
        require(info.amount >= amount, "Insufficient staked balance");

        uint256 rewards = calculateRewards(msg.sender) + info.unclaimedRewards;
        info.unclaimedRewards = 0;
        info.amount -= amount;
        info.timestamp = block.timestamp;
        totalStaked -= amount;

        uint256 totalPayout = amount + rewards;
        (bool success, ) = msg.sender.call{value: totalPayout}("");
        require(success, "Withdraw payout failed");

        emit Withdrawn(msg.sender, amount, rewards);
    }
}
