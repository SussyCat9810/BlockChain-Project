// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract ChainEscrow is ReentrancyGuard {
    enum Status {
        OPEN,
        FUNDED,
        ACCEPTED,
        SUBMITTED,
        COMPLETED,
        REFUNDED
    }

    struct Job {
        address client;
        address freelancer;
        uint256 amount;
        uint256 deadline;        // unix time by which the work must be submitted
        uint256 reviewPeriod;    // seconds the client has to review after submission
        uint256 submittedAt;     // unix time of submission (0 until submitted)
        bytes32 descriptionHash; // keccak256 of the off-chain job description
        bytes32 workHash;        // keccak256 of the off-chain submitted work
        Status status;
        string title;
    }

    uint256 public jobCount;
    mapping(uint256 => Job) private jobs;

    event JobCreated(uint256 indexed jobId, address indexed client, string title, uint256 amount, uint256 deadline, bytes32 descriptionHash);
    event JobFunded(uint256 indexed jobId, address indexed client, uint256 amount);
    event JobAccepted(uint256 indexed jobId, address indexed freelancer);
    event WorkSubmitted(uint256 indexed jobId, address indexed freelancer, bytes32 workHash);
    event PaymentReleased(uint256 indexed jobId, address indexed freelancer, uint256 amount);
    event JobRefunded(uint256 indexed jobId, address indexed client, uint256 amount);

    // ------------------------------------------------------------ modifiers

    modifier jobExists(uint256 jobId) {
        require(jobId < jobCount, "Job does not exist");
        _;
    }

    modifier onlyClient(uint256 jobId) {
        require(msg.sender == jobs[jobId].client, "Only the client can do this");
        _;
    }

    modifier onlyFreelancer(uint256 jobId) {
        require(msg.sender == jobs[jobId].freelancer, "Only the freelancer can do this");
        _;
    }

    modifier inStatus(uint256 jobId, Status expected) {
        require(jobs[jobId].status == expected, "Job is not in the required status");
        _;
    }

    // --------------------------------------------------------------- client

    /// @notice Create a job. It stays OPEN until the client funds it.
    function createJob(
        string calldata title,
        bytes32 descriptionHash,
        uint256 amount,
        uint256 deadline,
        uint256 reviewPeriod
    ) external returns (uint256 jobId) {
        require(bytes(title).length > 0, "Title is required");
        require(amount > 0, "Amount must be greater than zero");
        require(deadline > block.timestamp, "Deadline must be in the future");
        require(reviewPeriod > 0, "Review period must be greater than zero");

        jobId = jobCount++;
        Job storage j = jobs[jobId];
        j.client = msg.sender;
        j.amount = amount;
        j.deadline = deadline;
        j.reviewPeriod = reviewPeriod;
        j.descriptionHash = descriptionHash;
        j.title = title;
        j.status = Status.OPEN;

        emit JobCreated(jobId, msg.sender, title, amount, deadline, descriptionHash);
    }

    /// @notice Deposit exactly the job amount into the contract.
    function fundJob(uint256 jobId)
        external
        payable
        jobExists(jobId)
        onlyClient(jobId)
        inStatus(jobId, Status.OPEN)
    {
        Job storage j = jobs[jobId];
        require(msg.value == j.amount, "Send exactly the job amount");
        require(block.timestamp < j.deadline, "Deadline has already passed");

        j.status = Status.FUNDED;
        emit JobFunded(jobId, msg.sender, msg.value);
    }

    /// @notice Approve the submitted work and pay the freelancer.
    function approveWork(uint256 jobId)
        external
        jobExists(jobId)
        onlyClient(jobId)
        inStatus(jobId, Status.SUBMITTED)
        nonReentrant
    {
        _release(jobId);
    }

    
    function refundJob(uint256 jobId)
        external
        jobExists(jobId)
        onlyClient(jobId)
        nonReentrant
    {
        Job storage j = jobs[jobId];

        if (j.status == Status.FUNDED) {
            // nobody accepted yet: the client may cancel at any time
        } else if (j.status == Status.ACCEPTED) {
            require(block.timestamp > j.deadline, "Deadline has not passed yet");
        } else {
            revert("Refund not allowed in this status");
        }

        uint256 amount = j.amount;
        j.status = Status.REFUNDED; // effects before interaction

        (bool ok, ) = payable(j.client).call{value: amount}("");
        require(ok, "Refund transfer failed");

        emit JobRefunded(jobId, j.client, amount);
    }

    // ----------------------------------------------------------- freelancer

    /// @notice The first freelancer to call this takes the job.
    function acceptJob(uint256 jobId)
        external
        jobExists(jobId)
        inStatus(jobId, Status.FUNDED)
    {
        Job storage j = jobs[jobId];
        require(msg.sender != j.client, "Client cannot accept own job");
        require(block.timestamp < j.deadline, "Deadline has already passed");

        j.freelancer = msg.sender;
        j.status = Status.ACCEPTED;
        emit JobAccepted(jobId, msg.sender);
    }

    /// @notice Record the hash of the delivered work.
    function submitWork(uint256 jobId, bytes32 workHash)
        external
        jobExists(jobId)
        onlyFreelancer(jobId)
        inStatus(jobId, Status.ACCEPTED)
    {
        Job storage j = jobs[jobId];
        require(block.timestamp <= j.deadline, "Deadline has passed");
        require(workHash != bytes32(0), "Work hash is required");

        j.workHash = workHash;
        j.submittedAt = block.timestamp;
        j.status = Status.SUBMITTED;
        emit WorkSubmitted(jobId, msg.sender, workHash);
    }

    /// @notice If the client stays silent for the whole review period, the freelancer can claim payment.
    function claimPayment(uint256 jobId)
        external
        jobExists(jobId)
        onlyFreelancer(jobId)
        inStatus(jobId, Status.SUBMITTED)
        nonReentrant
    {
        Job storage j = jobs[jobId];
        require(block.timestamp > j.submittedAt + j.reviewPeriod, "Review period is still running");
        _release(jobId);
    }

    // ---------------------------------------------------------------- views

    function getJob(uint256 jobId) external view jobExists(jobId) returns (Job memory) {
        return jobs[jobId];
    }

    // -------------------------------------------------------------- internal

    function _release(uint256 jobId) internal {
        Job storage j = jobs[jobId];
        uint256 amount = j.amount;
        j.status = Status.COMPLETED; // effects before interaction

        (bool ok, ) = payable(j.freelancer).call{value: amount}("");
        require(ok, "Payment transfer failed");

        emit PaymentReleased(jobId, j.freelancer, amount);
    }
}
