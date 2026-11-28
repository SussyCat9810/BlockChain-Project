import { ZeroAddress, id, keccak256, formatEther } from "ethers";
import deployment from "../contract.json";

export const CONTRACT_ADDRESS = deployment.address;
export const CONTRACT_ABI = deployment.abi;
export const CHAIN_ID = deployment.chainId;
export const LOCAL_RPC = "http://127.0.0.1:8545";

export const STATUS = ["OPEN", "FUNDED", "ACCEPTED", "SUBMITTED", "COMPLETED", "REFUNDED"];

export const STATUS_LABEL = {
  OPEN: "Awaiting deposit",
  FUNDED: "Open for freelancers",
  ACCEPTED: "In progress",
  SUBMITTED: "Under review",
  COMPLETED: "Paid",
  REFUNDED: "Refunded",
};

export function toJob(id, j) {
  return {
    id,
    client: j.client,
    freelancer: j.freelancer,
    amount: j.amount,
    deadline: Number(j.deadline),
    reviewPeriod: Number(j.reviewPeriod),
    submittedAt: Number(j.submittedAt),
    descriptionHash: j.descriptionHash,
    workHash: j.workHash,
    status: STATUS[Number(j.status)],
    title: j.title,
  };
}

export const hasFreelancer = (job) => job.freelancer !== ZeroAddress;
export const sameAddress = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const shortAddress = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const shortHash = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "");
export const eth = (wei) => {
  const s = formatEther(wei);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
};

export function fmtDate(ts) {
  return new Date(ts * 1000).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtDuration(seconds) {
  const s = Math.abs(Math.round(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Fingerprint of off-chain content: a file (raw bytes) or text (UTF-8). Same keccak256 the contract stores. */
export async function hashContent({ text, file }) {
  if (file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return keccak256(bytes);
  }
  return id((text || "").trim());
}

// Job descriptions live off-chain. For this demo they are kept in the browser, keyed by their hash.
export function saveDescription(hash, text) {
  try {
    localStorage.setItem("chainescrow:desc:" + hash, text);
  } catch {
    /* storage can be unavailable; the hash on-chain still works */
  }
}
export function readDescription(hash) {
  try {
    return localStorage.getItem("chainescrow:desc:" + hash);
  } catch {
    return null;
  }
}

export function friendlyError(e) {
  if (e?.code === "ACTION_REJECTED" || e?.info?.error?.code === 4001) {
    return "You rejected the transaction in MetaMask.";
  }
  const raw =
    e?.reason ||
    e?.revert?.args?.[0] ||
    e?.info?.error?.data?.message ||
    e?.info?.error?.message ||
    e?.shortMessage ||
    e?.message ||
    "Something went wrong.";
  const m = /reverted with reason string '([^']+)'/.exec(raw);
  if (m) return m[1];
  if (/nonce/i.test(raw)) {
    return "MetaMask's nonce is out of sync (usually after restarting the local node). In MetaMask: Settings > Advanced > Clear activity tab data.";
  }
  return raw.length > 180 ? raw.slice(0, 180) + "…" : raw;
}
