// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IChainEscrow {
    function createJob(string calldata, bytes32, uint256, uint256, uint256) external returns (uint256);
    function fundJob(uint256) external payable;
    function acceptJob(uint256) external;
    function submitWork(uint256, bytes32) external;
    function claimPayment(uint256) external;
    function refundJob(uint256) external;
}

/// @dev Test-only contract. It acts as a freelancer and tries to re-enter claimPayment
///      while receiving its payment, to show that the escrow is protected.
contract ReentrancyAttacker {
    IChainEscrow public escrow;
    uint256 public jobId;
    bool public reentered;
    bool public reentryBlocked;

    constructor(address escrowAddress) {
        escrow = IChainEscrow(escrowAddress);
    }

    function acceptAndSubmit(uint256 id) external {
        jobId = id;
        escrow.acceptJob(id);
        escrow.submitWork(id, keccak256("attacker work"));
    }

    function attack() external {
        escrow.claimPayment(jobId);
    }

    receive() external payable {
        if (!reentered) {
            reentered = true;
            try escrow.claimPayment(jobId) {
                reentryBlocked = false;
            } catch {
                reentryBlocked = true;
            }
        }
    }
}
