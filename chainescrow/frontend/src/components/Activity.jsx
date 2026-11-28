import { eth, fmtDate, shortAddress, shortHash } from "../lib/chain";

function describe(ev) {
  const a = ev.args;
  const job = `Job #${a.jobId}`;
  switch (ev.name) {
    case "JobCreated":
      return `${job} created: “${a.title}” for ${eth(a.amount)} ETH`;
    case "JobFunded":
      return `${job} funded with ${eth(a.amount)} ETH`;
    case "JobAccepted":
      return `${job} accepted by ${shortAddress(a.freelancer)}`;
    case "WorkSubmitted":
      return `${job}: work submitted by ${shortAddress(a.freelancer)}`;
    case "PaymentReleased":
      return `${job}: ${eth(a.amount)} ETH paid to ${shortAddress(a.freelancer)}`;
    case "JobRefunded":
      return `${job}: ${eth(a.amount)} ETH refunded to ${shortAddress(a.client)}`;
    default:
      return ev.name;
  }
}

export default function Activity({ events }) {
  if (events.length === 0) {
    return <p className="empty">Nothing has happened on this contract yet. Every transaction will show up here.</p>;
  }
  return (
    <ol className="activity">
      {events.map((ev) => (
        <li key={ev.txHash + ev.logIndex}>
          <div className="act-main">
            <strong>{ev.name}</strong>
            <span>{describe(ev)}</span>
          </div>
          <div className="act-meta muted small">
            <span>{ev.timestamp ? fmtDate(ev.timestamp) : ""}</span>
            <span>Block {ev.blockNumber}</span>
            <span title={ev.txHash}>Tx {shortHash(ev.txHash)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
