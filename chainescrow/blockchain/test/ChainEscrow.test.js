const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-network-helpers");

const Status = { OPEN: 0, FUNDED: 1, ACCEPTED: 2, SUBMITTED: 3, COMPLETED: 4, REFUNDED: 5 };
const AMOUNT = ethers.parseEther("1");
const DAY = 24 * 60 * 60;
const REVIEW = 3 * DAY;

describe("ChainEscrow", function () {
  async function deployFixture() {
    const [client, freelancer, other] = await ethers.getSigners();
    const Escrow = await ethers.getContractFactory("ChainEscrow");
    const escrow = await Escrow.deploy();
    const descHash = ethers.id("Build a landing page");
    const deadline = (await time.latest()) + 7 * DAY;
    return { escrow, client, freelancer, other, descHash, deadline };
  }

  // helpers that move a job through the life cycle
  async function createJob(f) {
    await f.escrow.connect(f.client).createJob("Landing page", f.descHash, AMOUNT, f.deadline, REVIEW);
    return 0;
  }
  async function fundedJob(f) {
    const id = await createJob(f);
    await f.escrow.connect(f.client).fundJob(id, { value: AMOUNT });
    return id;
  }
  async function acceptedJob(f) {
    const id = await fundedJob(f);
    await f.escrow.connect(f.freelancer).acceptJob(id);
    return id;
  }
  async function submittedJob(f) {
    const id = await acceptedJob(f);
    await f.escrow.connect(f.freelancer).submitWork(id, ethers.id("final work"));
    return id;
  }

  describe("createJob", function () {
    it("stores the job as OPEN and emits JobCreated", async function () {
      const f = await loadFixture(deployFixture);
      await expect(f.escrow.connect(f.client).createJob("Landing page", f.descHash, AMOUNT, f.deadline, REVIEW))
        .to.emit(f.escrow, "JobCreated")
        .withArgs(0, f.client.address, "Landing page", AMOUNT, f.deadline, f.descHash);

      const job = await f.escrow.getJob(0);
      expect(job.client).to.equal(f.client.address);
      expect(job.amount).to.equal(AMOUNT);
      expect(job.descriptionHash).to.equal(f.descHash);
      expect(job.status).to.equal(Status.OPEN);
      expect(await f.escrow.jobCount()).to.equal(1);
    });

    it("rejects invalid input", async function () {
      const f = await loadFixture(deployFixture);
      const c = f.escrow.connect(f.client);
      await expect(c.createJob("", f.descHash, AMOUNT, f.deadline, REVIEW)).to.be.revertedWith("Title is required");
      await expect(c.createJob("x", f.descHash, 0, f.deadline, REVIEW)).to.be.revertedWith("Amount must be greater than zero");
      await expect(c.createJob("x", f.descHash, AMOUNT, (await time.latest()) - 1, REVIEW)).to.be.revertedWith("Deadline must be in the future");
      await expect(c.createJob("x", f.descHash, AMOUNT, f.deadline, 0)).to.be.revertedWith("Review period must be greater than zero");
    });
  });

  describe("fundJob", function () {
    it("locks the ether in the contract and sets FUNDED", async function () {
      const f = await loadFixture(deployFixture);
      const id = await createJob(f);
      await expect(f.escrow.connect(f.client).fundJob(id, { value: AMOUNT }))
        .to.emit(f.escrow, "JobFunded")
        .withArgs(id, f.client.address, AMOUNT);

      expect(await ethers.provider.getBalance(await f.escrow.getAddress())).to.equal(AMOUNT);
      expect((await f.escrow.getJob(id)).status).to.equal(Status.FUNDED);
    });

    it("rejects wrong amount, wrong caller and double funding", async function () {
      const f = await loadFixture(deployFixture);
      const id = await createJob(f);
      await expect(f.escrow.connect(f.client).fundJob(id, { value: AMOUNT - 1n })).to.be.revertedWith("Send exactly the job amount");
      await expect(f.escrow.connect(f.other).fundJob(id, { value: AMOUNT })).to.be.revertedWith("Only the client can do this");
      await f.escrow.connect(f.client).fundJob(id, { value: AMOUNT });
      await expect(f.escrow.connect(f.client).fundJob(id, { value: AMOUNT })).to.be.revertedWith("Job is not in the required status");
    });

    it("rejects a job that does not exist", async function () {
      const f = await loadFixture(deployFixture);
      await expect(f.escrow.connect(f.client).fundJob(99, { value: AMOUNT })).to.be.revertedWith("Job does not exist");
    });
  });

  describe("acceptJob and submitWork", function () {
    it("lets a freelancer accept a funded job", async function () {
      const f = await loadFixture(deployFixture);
      const id = await fundedJob(f);
      await expect(f.escrow.connect(f.freelancer).acceptJob(id))
        .to.emit(f.escrow, "JobAccepted")
        .withArgs(id, f.freelancer.address);
      const job = await f.escrow.getJob(id);
      expect(job.freelancer).to.equal(f.freelancer.address);
      expect(job.status).to.equal(Status.ACCEPTED);
    });

    it("rejects accepting an unfunded job, own job, or an already accepted job", async function () {
      const f = await loadFixture(deployFixture);
      const id = await createJob(f);
      await expect(f.escrow.connect(f.freelancer).acceptJob(id)).to.be.revertedWith("Job is not in the required status");
      await f.escrow.connect(f.client).fundJob(id, { value: AMOUNT });
      await expect(f.escrow.connect(f.client).acceptJob(id)).to.be.revertedWith("Client cannot accept own job");
      await f.escrow.connect(f.freelancer).acceptJob(id);
      await expect(f.escrow.connect(f.other).acceptJob(id)).to.be.revertedWith("Job is not in the required status");
    });

    it("records the work hash and submission time", async function () {
      const f = await loadFixture(deployFixture);
      const id = await acceptedJob(f);
      const workHash = ethers.id("final work");
      await expect(f.escrow.connect(f.freelancer).submitWork(id, workHash))
        .to.emit(f.escrow, "WorkSubmitted")
        .withArgs(id, f.freelancer.address, workHash);
      const job = await f.escrow.getJob(id);
      expect(job.workHash).to.equal(workHash);
      expect(job.submittedAt).to.equal(await time.latest());
      expect(job.status).to.equal(Status.SUBMITTED);
    });

    it("only the accepted freelancer can submit, and not after the deadline", async function () {
      const f = await loadFixture(deployFixture);
      const id = await acceptedJob(f);
      await expect(f.escrow.connect(f.other).submitWork(id, ethers.id("w"))).to.be.revertedWith("Only the freelancer can do this");
      await expect(f.escrow.connect(f.client).submitWork(id, ethers.id("w"))).to.be.revertedWith("Only the freelancer can do this");
      await expect(f.escrow.connect(f.freelancer).submitWork(id, ethers.ZeroHash)).to.be.revertedWith("Work hash is required");
      await time.increaseTo(f.deadline + 1);
      await expect(f.escrow.connect(f.freelancer).submitWork(id, ethers.id("w"))).to.be.revertedWith("Deadline has passed");
    });
  });

  describe("approveWork (happy path)", function () {
    it("pays the freelancer and completes the job", async function () {
      const f = await loadFixture(deployFixture);
      const id = await submittedJob(f);
      await expect(f.escrow.connect(f.client).approveWork(id))
        .to.changeEtherBalances([f.escrow, f.freelancer], [-AMOUNT, AMOUNT]);
      expect((await f.escrow.getJob(id)).status).to.equal(Status.COMPLETED);
    });

    it("emits PaymentReleased", async function () {
      const f = await loadFixture(deployFixture);
      const id = await submittedJob(f);
      await expect(f.escrow.connect(f.client).approveWork(id))
        .to.emit(f.escrow, "PaymentReleased")
        .withArgs(id, f.freelancer.address, AMOUNT);
    });

    it("only the client can approve, only after submission, and only once", async function () {
      const f = await loadFixture(deployFixture);
      const id = await acceptedJob(f);
      await expect(f.escrow.connect(f.client).approveWork(id)).to.be.revertedWith("Job is not in the required status");
      await f.escrow.connect(f.freelancer).submitWork(id, ethers.id("w"));
      await expect(f.escrow.connect(f.freelancer).approveWork(id)).to.be.revertedWith("Only the client can do this");
      await expect(f.escrow.connect(f.other).approveWork(id)).to.be.revertedWith("Only the client can do this");
      await f.escrow.connect(f.client).approveWork(id);
      await expect(f.escrow.connect(f.client).approveWork(id)).to.be.revertedWith("Job is not in the required status");
    });
  });

  describe("refundJob", function () {
    it("refunds the client when no freelancer has accepted", async function () {
      const f = await loadFixture(deployFixture);
      const id = await fundedJob(f);
      await expect(f.escrow.connect(f.client).refundJob(id))
        .to.emit(f.escrow, "JobRefunded")
        .withArgs(id, f.client.address, AMOUNT);
      expect((await f.escrow.getJob(id)).status).to.equal(Status.REFUNDED);
    });

    it("moves the money back to the client", async function () {
      const f = await loadFixture(deployFixture);
      const id = await fundedJob(f);
      await expect(f.escrow.connect(f.client).refundJob(id))
        .to.changeEtherBalances([f.escrow, f.client], [-AMOUNT, AMOUNT]);
    });

    it("blocks an early refund after acceptance, then allows it once the deadline has passed", async function () {
      const f = await loadFixture(deployFixture);
      const id = await acceptedJob(f);
      await expect(f.escrow.connect(f.client).refundJob(id)).to.be.revertedWith("Deadline has not passed yet");
      await time.increaseTo(f.deadline + 1);
      await expect(f.escrow.connect(f.client).refundJob(id))
        .to.changeEtherBalances([f.escrow, f.client], [-AMOUNT, AMOUNT]);
      expect((await f.escrow.getJob(id)).status).to.equal(Status.REFUNDED);
    });

    it("rejects refunds from non-clients and in the wrong status", async function () {
      const f = await loadFixture(deployFixture);
      const openId = await createJob(f);
      await expect(f.escrow.connect(f.client).refundJob(openId)).to.be.revertedWith("Refund not allowed in this status");
      await f.escrow.connect(f.client).fundJob(openId, { value: AMOUNT });
      await expect(f.escrow.connect(f.other).refundJob(openId)).to.be.revertedWith("Only the client can do this");
      await expect(f.escrow.connect(f.freelancer).refundJob(openId)).to.be.revertedWith("Only the client can do this");
    });

    it("cannot refund after submission or twice", async function () {
      const f = await loadFixture(deployFixture);
      const id = await submittedJob(f);
      await time.increaseTo(f.deadline + 1);
      await expect(f.escrow.connect(f.client).refundJob(id)).to.be.revertedWith("Refund not allowed in this status");

      const f2 = await loadFixture(deployFixture);
      const id2 = await fundedJob(f2);
      await f2.escrow.connect(f2.client).refundJob(id2);
      await expect(f2.escrow.connect(f2.client).refundJob(id2)).to.be.revertedWith("Refund not allowed in this status");
    });
  });

  describe("claimPayment", function () {
    it("lets the freelancer claim after the review period", async function () {
      const f = await loadFixture(deployFixture);
      const id = await submittedJob(f);
      await expect(f.escrow.connect(f.freelancer).claimPayment(id)).to.be.revertedWith("Review period is still running");
      await time.increase(REVIEW + 1);
      await expect(f.escrow.connect(f.freelancer).claimPayment(id))
        .to.changeEtherBalances([f.escrow, f.freelancer], [-AMOUNT, AMOUNT]);
      expect((await f.escrow.getJob(id)).status).to.equal(Status.COMPLETED);
    });

    it("only the freelancer can claim, and only for submitted jobs", async function () {
      const f = await loadFixture(deployFixture);
      const id = await acceptedJob(f);
      await expect(f.escrow.connect(f.freelancer).claimPayment(id)).to.be.revertedWith("Job is not in the required status");
      await f.escrow.connect(f.freelancer).submitWork(id, ethers.id("w"));
      await time.increase(REVIEW + 1);
      await expect(f.escrow.connect(f.client).claimPayment(id)).to.be.revertedWith("Only the freelancer can do this");
      await expect(f.escrow.connect(f.other).claimPayment(id)).to.be.revertedWith("Only the freelancer can do this");
    });

    it("cannot be claimed twice", async function () {
      const f = await loadFixture(deployFixture);
      const id = await submittedJob(f);
      await time.increase(REVIEW + 1);
      await f.escrow.connect(f.freelancer).claimPayment(id);
      await expect(f.escrow.connect(f.freelancer).claimPayment(id)).to.be.revertedWith("Job is not in the required status");
    });
  });

  describe("reentrancy protection", function () {
    it("blocks a malicious freelancer contract from re-entering claimPayment", async function () {
      const f = await loadFixture(deployFixture);
      const Attacker = await ethers.getContractFactory("ReentrancyAttacker");
      const attacker = await Attacker.deploy(await f.escrow.getAddress());

      // two funded jobs, so there is extra money in the contract that a successful attack could steal
      for (let i = 0; i < 2; i++) {
        await f.escrow.connect(f.client).createJob("Job " + i, f.descHash, AMOUNT, f.deadline, REVIEW);
        await f.escrow.connect(f.client).fundJob(i, { value: AMOUNT });
      }
      await attacker.acceptAndSubmit(0);
      await time.increase(REVIEW + 1);

      const escrowAddr = await f.escrow.getAddress();
      await attacker.attack();

      expect(await attacker.reentered()).to.equal(true);        // it tried
      expect(await attacker.reentryBlocked()).to.equal(true);   // and was stopped
      expect(await ethers.provider.getBalance(await attacker.getAddress())).to.equal(AMOUNT); // paid once only
      expect(await ethers.provider.getBalance(escrowAddr)).to.equal(AMOUNT);                  // other job's money intact
    });
  });
});
