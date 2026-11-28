import { useState } from "react";
import HashInput from "./HashInput";
import {
  STATUS_LABEL,
  eth,
  fmtDate,
  fmtDuration,
  hasFreelancer,
  hashContent,
  readDescription,
  sameAddress,
  shortAddress,
  shortHash,
} from "../lib/chain";

const STEPS = ["Created", "Funded", "Accepted", "Submitted", "Paid"];
const STEP_INDEX = { OPEN: 0, FUNDED: 1, ACCEPTED: 2, SUBMITTED: 3, COMPLETED: 4, REFUNDED: -1 };

function Stepper({ status }) {
  if (status === "REFUNDED") {
    return <p className="refunded-note">The deposit went back to the client. This job is closed.</p>;
  }
  const current = STEP_INDEX[status];
  return (
    <ol className="stepper" aria-label="Job progress">
      {STEPS.map((label, i) => (
        <li key={label} className={i <= current ? "done" : ""} aria-current={i === current ? "step" : undefined}>
          <span className="dot" />
          <span className="steplabel">{label}</span>
        </li>
      ))}
    </ol>
  );
}

function VerifyBox({ job }) {
  const [input, setInput] = useState({ text: "", file: null });
  const [result, setResult] = useState(null);

  async function check() {
    const hash = await hashContent(input);
    if (hash === job.descriptionHash) setResult({ ok: true, text: "Matches the job description stored on-chain." });
    else if (job.workHash !== "0x" + "0".repeat(64) && hash === job.workHash)
      setResult({ ok: true, text: "Matches the submitted work stored on-chain." });
    else setResult({ ok: false, text: "No match. This content is different from what was recorded on-chain." });
  }

  return (
    <details className="verify">
      <summary>Check a file or text against the on-chain hashes</summary>
      <HashInput value={input} onChange={setInput} placeholder="Paste the description or work text here" rows={2} />
      <button type="button" onClick={check} disabled={!input.file && !input.text.trim()}>
        Compare
      </button>
      {result && <p className={result.ok ? "verify-ok" : "verify-bad"}>{result.text}</p>}
    </details>
  );
}

export default function JobRow({ job, account, now, busy, run, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const [work, setWork] = useState({ text: "", file: null });

  const isClient = sameAddress(account, job.client);
  const isFreelancer = hasFreelancer(job) && sameAddress(account, job.freelancer);
  const description = readDescription(job.descriptionHash);
  const overdue = now > job.deadline;
  const reviewEnds = job.submittedAt + job.reviewPeriod;
  const reviewOver = now > reviewEnds;
  const locked = ["FUNDED", "ACCEPTED", "SUBMITTED"].includes(job.status);
  const disabled = !!busy;

  function fund() {
    return run("Depositing payment", (c) => c.fundJob(job.id, { value: job.amount }));
  }
  function accept() {
    return run("Accepting job", (c) => c.acceptJob(job.id));
  }
  async function submitWork() {
    const hash = await hashContent(work);
    const ok = await run("Submitting work", (c) => c.submitWork(job.id, hash));
    if (ok) setWork({ text: "", file: null });
  }
  function approve() {
    return run("Approving and paying", (c) => c.approveWork(job.id));
  }
  function refund() {
    return run("Refunding", (c) => c.refundJob(job.id));
  }
  function claim() {
    return run("Claiming payment", (c) => c.claimPayment(job.id));
  }

  return (
    <li className={"job" + (open ? " open" : "")}>
      <button className="job-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="job-id">#{job.id}</span>
        <span className="job-title">{job.title}</span>
        <span className={"pill s-" + job.status}>{STATUS_LABEL[job.status]}</span>
        <span className={"job-amount" + (locked ? " locked" : "")}>{eth(job.amount)} ETH</span>
      </button>

      {open && (
        <div className="job-body">
          <Stepper status={job.status} />

          <dl className="facts">
            <div>
              <dt>Client</dt>
              <dd>
                {shortAddress(job.client)}
                {isClient && <em className="you">you</em>}
              </dd>
            </div>
            <div>
              <dt>Freelancer</dt>
              <dd>
                {hasFreelancer(job) ? shortAddress(job.freelancer) : "Not accepted yet"}
                {isFreelancer && <em className="you">you</em>}
              </dd>
            </div>
            <div>
              <dt>Deadline</dt>
              <dd>
                {fmtDate(job.deadline)}
                {["FUNDED", "ACCEPTED"].includes(job.status) && (
                  <span className={"muted small " + (overdue ? "late" : "")}>
                    {" "}
                    ({overdue ? "passed " : "in "}
                    {fmtDuration(job.deadline - now)}
                    {overdue ? " ago" : ""})
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Review time</dt>
              <dd>{fmtDuration(job.reviewPeriod)} after submission</dd>
            </div>
            <div className="wide">
              <dt>Description</dt>
              <dd>
                {description ? description : <span className="muted">Stored off-chain, not available in this browser.</span>}
                <span className="hash">hash {shortHash(job.descriptionHash)}</span>
              </dd>
            </div>
            {["SUBMITTED", "COMPLETED"].includes(job.status) && (
              <div className="wide">
                <dt>Submitted work</dt>
                <dd>
                  <span className="hash">hash {shortHash(job.workHash)}</span>
                </dd>
              </div>
            )}
          </dl>

          <div className="actions">
            {job.status === "OPEN" && isClient && (
              <>
                <p>This job is not funded yet. Deposit {eth(job.amount)} ETH so freelancers can accept it.</p>
                <button className="primary" disabled={disabled} onClick={fund}>
                  Deposit {eth(job.amount)} ETH
                </button>
              </>
            )}
            {job.status === "OPEN" && !isClient && <p className="muted">Waiting for the client to deposit the payment.</p>}

            {job.status === "FUNDED" && isClient && (
              <>
                <p>The payment is locked. You can cancel and take it back until a freelancer accepts.</p>
                <button disabled={disabled} onClick={refund}>
                  Cancel and refund
                </button>
              </>
            )}
            {job.status === "FUNDED" && !isClient && account && (
              <>
                <p>Accept this job to commit to the deadline. The payment is already locked in the contract.</p>
                <button className="primary" disabled={disabled || overdue} onClick={accept}>
                  Accept job
                </button>
              </>
            )}

            {job.status === "ACCEPTED" && isFreelancer && (
              <>
                <p>Submit your finished work. Only its hash is recorded on-chain.</p>
                <HashInput value={work} onChange={setWork} placeholder="Paste a link or the text of your delivery" rows={2} />
                <button
                  className="primary"
                  disabled={disabled || overdue || (!work.file && !work.text.trim())}
                  onClick={submitWork}
                >
                  Submit work
                </button>
                {overdue && <p className="late">The deadline has passed, so the client can now claim a refund.</p>}
              </>
            )}
            {job.status === "ACCEPTED" && isClient && (
              <>
                <p>
                  {overdue
                    ? "The freelancer missed the deadline. You can take the payment back."
                    : "Waiting for the freelancer to submit. You can claim a refund only after the deadline passes."}
                </p>
                <button disabled={disabled || !overdue} onClick={refund}>
                  Claim refund
                </button>
              </>
            )}
            {job.status === "ACCEPTED" && !isClient && !isFreelancer && <p className="muted">Another freelancer is working on this job.</p>}

            {job.status === "SUBMITTED" && isClient && (
              <>
                <p>
                  Review the work, then approve to pay the freelancer. If you do nothing until {fmtDate(reviewEnds)}, the
                  freelancer can claim the payment.
                </p>
                <button className="primary" disabled={disabled} onClick={approve}>
                  Approve and pay {eth(job.amount)} ETH
                </button>
              </>
            )}
            {job.status === "SUBMITTED" && isFreelancer && (
              <>
                <p>
                  {reviewOver
                    ? "The client did not respond in time. You can claim the payment now."
                    : `Waiting for the client. You can claim the payment after ${fmtDate(reviewEnds)} (${fmtDuration(reviewEnds - now)} left).`}
                </p>
                <button className="primary" disabled={disabled || !reviewOver} onClick={claim}>
                  Claim payment
                </button>
              </>
            )}
            {job.status === "SUBMITTED" && !isClient && !isFreelancer && <p className="muted">The client is reviewing the submitted work.</p>}

            {job.status === "COMPLETED" && <p className="verify-ok">{eth(job.amount)} ETH was paid to the freelancer.</p>}
          </div>

          <VerifyBox job={job} />
        </div>
      )}
    </li>
  );
}
