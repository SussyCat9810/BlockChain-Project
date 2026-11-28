import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserProvider, Contract } from "ethers";
import JobRow from "./components/JobRow";
import NewJobForm from "./components/NewJobForm";
import Activity from "./components/Activity";
import DevTools from "./components/DevTools";
import {
  CHAIN_ID,
  CONTRACT_ABI,
  CONTRACT_ADDRESS,
  LOCAL_RPC,
  eth,
  friendlyError,
  sameAddress,
  shortAddress,
  hasFreelancer,
  toJob,
} from "./lib/chain";

const FILTERS = [
  { key: "all", label: "All jobs" },
  { key: "open", label: "Open for freelancers" },
  { key: "client", label: "I'm the client" },
  { key: "freelancer", label: "I'm the freelancer" },
];

export default function App() {
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [events, setEvents] = useState([]);
  const [locked, setLocked] = useState(0n);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const [noContract, setNoContract] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("jobs");
  const [filter, setFilter] = useState("all");
  const blockTimes = useRef(new Map());

  const hasWallet = typeof window !== "undefined" && !!window.ethereum;
  const provider = useMemo(() => (hasWallet ? new BrowserProvider(window.ethereum) : null), [hasWallet]);
  const wrongNetwork = chainId !== null && chainId !== CHAIN_ID;

  // ---- wallet ---------------------------------------------------------------
  useEffect(() => {
    if (!hasWallet) return;
    window.ethereum.request({ method: "eth_accounts" }).then((a) => setAccount(a[0] || null));
    window.ethereum.request({ method: "eth_chainId" }).then((c) => setChainId(parseInt(c, 16)));
    const onAccounts = (a) => setAccount(a[0] || null);
    const onChain = () => window.location.reload();
    window.ethereum.on("accountsChanged", onAccounts);
    window.ethereum.on("chainChanged", onChain);
    return () => {
      window.ethereum.removeListener("accountsChanged", onAccounts);
      window.ethereum.removeListener("chainChanged", onChain);
    };
  }, [hasWallet]);

  async function connect() {
    setError("");
    if (!hasWallet) {
      setError("MetaMask was not found. Install the MetaMask browser extension and reload this page.");
      return;
    }
    try {
      const a = await window.ethereum.request({ method: "eth_requestAccounts" });
      setAccount(a[0] || null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function switchNetwork() {
    const hex = "0x" + CHAIN_ID.toString(16);
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      if (e?.code === 4902 || e?.error?.code === 4902) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: hex,
                chainName: "Hardhat Local",
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: [LOCAL_RPC],
              },
            ],
          });
        } catch (e2) {
          setError(friendlyError(e2));
        }
      } else {
        setError(friendlyError(e));
      }
    }
  }

  // ---- reading from the chain ----------------------------------------------
  const refresh = useCallback(async () => {
    if (!provider || wrongNetwork || chainId === null) return;
    try {
      const code = await provider.getCode(CONTRACT_ADDRESS);
      if (code === "0x") {
        setNoContract(true);
        return;
      }
      setNoContract(false);

      const reader = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const count = Number(await reader.jobCount());
      const list = await Promise.all(Array.from({ length: count }, (_, i) => reader.getJob(i).then((j) => toJob(i, j))));
      setJobs(list.reverse());

      const latest = await provider.getBlock("latest");
      setNow(latest.timestamp);
      setLocked(await provider.getBalance(CONTRACT_ADDRESS));

      const logs = await provider.getLogs({ address: CONTRACT_ADDRESS, fromBlock: 0, toBlock: "latest" });
      const parsed = [];
      for (const log of logs) {
        const p = reader.interface.parseLog(log);
        if (!p) continue;
        if (!blockTimes.current.has(log.blockNumber)) {
          const b = await provider.getBlock(log.blockNumber);
          blockTimes.current.set(log.blockNumber, b.timestamp);
        }
        parsed.push({
          name: p.name,
          args: p.args,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          txHash: log.transactionHash,
          timestamp: blockTimes.current.get(log.blockNumber),
        });
      }
      setEvents(parsed.reverse());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [provider, wrongNetwork, chainId]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  // ---- sending transactions ---------------------------------------------------
  /** fn receives a contract connected to the signer and returns a transaction. Resolves true on success. */
  async function run(label, fn) {
    setError("");
    setBusy(label + ". Confirm in MetaMask…");
    try {
      const signer = await provider.getSigner();
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await fn(contract);
      setBusy(label + ". Waiting for the block…");
      await tx.wait();
      await refresh();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy("");
    }
  }

  // ---- derived view -----------------------------------------------------------
  const visibleJobs = jobs.filter((j) => {
    if (filter === "open") return j.status === "FUNDED";
    if (filter === "client") return sameAddress(account, j.client);
    if (filter === "freelancer") return hasFreelancer(j) && sameAddress(account, j.freelancer);
    return true;
  });

  const connected = !!account && !wrongNetwork;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">ChainEscrow</div>
        <div className="wallet">
          {account ? (
            <span className="chip" title={account}>
              {shortAddress(account)}
            </span>
          ) : (
            <button className="primary" onClick={connect}>
              Connect MetaMask
            </button>
          )}
        </div>
      </header>

      <section className="vault">
        <div>
          <p className="vault-label">Held in escrow right now</p>
          <p className="vault-amount">
            {eth(locked)} <span>ETH</span>
          </p>
        </div>
        <p className="vault-note">
          The contract, not a platform, holds this money. It is released only to the freelancer on approval, or back to the client under the
          refund rules.
        </p>
      </section>

      {error && (
        <div className="banner error" role="alert">
          <span>{error}</span>
          <button className="link" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}
      {busy && <div className="banner busy">{busy}</div>}

      {!hasWallet && (
        <div className="gate">
          <h2>MetaMask is required</h2>
          <p>Install the MetaMask browser extension, then reload this page. Your wallet address is your identity here, so there is no sign-up.</p>
        </div>
      )}

      {hasWallet && !account && (
        <div className="gate">
          <h2>Connect your wallet to start</h2>
          <p>Use one account as the client and another as the freelancer to try the whole flow.</p>
          <button className="primary" onClick={connect}>
            Connect MetaMask
          </button>
        </div>
      )}

      {account && wrongNetwork && (
        <div className="gate">
          <h2>Wrong network</h2>
          <p>This contract is deployed on chain ID {CHAIN_ID} (the local Hardhat network). MetaMask is on a different network.</p>
          <button className="primary" onClick={switchNetwork}>
            Switch to Hardhat Local
          </button>
        </div>
      )}

      {connected && noContract && (
        <div className="gate">
          <h2>Contract not found</h2>
          <p>
            There is no ChainEscrow contract at {shortAddress(CONTRACT_ADDRESS)} on this network. If you restarted the local node, run the
            deploy script again and reload this page.
          </p>
          <code>npm run deploy</code>
        </div>
      )}

      {connected && !noContract && (
        <main className="layout">
          <aside className="side">
            <NewJobForm now={now} busy={busy} disabled={!connected} run={run} onError={setError} />
            {chainId === 31337 && <DevTools now={now} onDone={refresh} onError={setError} />}
          </aside>

          <div className="content">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "jobs"} className={tab === "jobs" ? "on" : ""} onClick={() => setTab("jobs")}>
                Jobs
              </button>
              <button role="tab" aria-selected={tab === "activity"} className={tab === "activity" ? "on" : ""} onClick={() => setTab("activity")}>
                Transactions
              </button>
            </div>

            {tab === "jobs" && (
              <>
                <div className="filters">
                  {FILTERS.map((f) => (
                    <button key={f.key} className={filter === f.key ? "on" : ""} onClick={() => setFilter(f.key)}>
                      {f.label}
                    </button>
                  ))}
                </div>
                {visibleJobs.length === 0 ? (
                  <p className="empty">
                    {jobs.length === 0
                      ? "No jobs yet. Create one on the left to start an escrow."
                      : "No jobs match this filter."}
                  </p>
                ) : (
                  <ul className="jobs">
                    {visibleJobs.map((j, i) => (
                      <JobRow key={j.id} job={j} account={account} now={now} busy={busy} run={run} defaultOpen={i === 0} />
                    ))}
                  </ul>
                )}
              </>
            )}

            {tab === "activity" && <Activity events={events} />}
          </div>
        </main>
      )}
    </div>
  );
}
