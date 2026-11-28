import { useState } from "react";
import { id as keccakText, parseEther } from "ethers";
import { saveDescription } from "../lib/chain";

export default function NewJobForm({ now, busy, disabled, run, onError }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("0.5");
  const [deadlineHours, setDeadlineHours] = useState("72");
  const [reviewHours, setReviewHours] = useState("24");
  const [fundNow, setFundNow] = useState(true);

  async function submit(e) {
    e.preventDefault();
    let value, deadline, review;
    try {
      value = parseEther(amount.trim());
      deadline = now + Math.round(Number(deadlineHours) * 3600);
      review = Math.round(Number(reviewHours) * 3600);
      if (!(Number(deadlineHours) > 0) || !(Number(reviewHours) > 0)) throw new Error("Deadline and review time must be greater than zero.");
    } catch (err) {
      onError(err.message.includes("invalid") || err.message.includes("decimal") ? "Enter the amount as a number of ETH, for example 0.5." : err.message);
      return;
    }

    const descHash = keccakText(description.trim());
    saveDescription(descHash, description.trim());

    const ok = await run(fundNow ? "Creating and funding job" : "Creating job", async (c) => {
      const tx = await c.createJob(title.trim(), descHash, value, deadline, review);
      const receipt = await tx.wait();
      if (!fundNow) return tx;
      const created = receipt.logs
        .map((l) => {
          try {
            return c.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((p) => p && p.name === "JobCreated");
      return c.fundJob(created.args.jobId, { value });
    });
    if (ok) {
      setTitle("");
      setDescription("");
    }
  }

  return (
    <form className="panel form" onSubmit={submit}>
      <h2>New job</h2>
      <label>
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Design a landing page" required />
      </label>
      <label>
        Description
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What exactly should be delivered? Only its hash goes on-chain."
          required
        />
      </label>
      <label>
        Payment (ETH)
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required />
      </label>
      <div className="row2">
        <label>
          Deadline (hours)
          <input value={deadlineHours} onChange={(e) => setDeadlineHours(e.target.value)} inputMode="decimal" required />
        </label>
        <label>
          Review time (hours)
          <input value={reviewHours} onChange={(e) => setReviewHours(e.target.value)} inputMode="decimal" required />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={fundNow} onChange={(e) => setFundNow(e.target.checked)} />
        Deposit the payment right away
      </label>
      <button className="primary" disabled={disabled || !!busy}>
        {fundNow ? "Create job and deposit" : "Create job"}
      </button>
    </form>
  );
}
