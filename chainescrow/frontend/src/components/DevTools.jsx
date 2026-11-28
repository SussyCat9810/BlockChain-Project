import { JsonRpcProvider } from "ethers";
import { LOCAL_RPC, fmtDate } from "../lib/chain";

/** Local-network only: moves the Hardhat clock forward so deadline and review-period rules can be shown in a demo. */
export default function DevTools({ now, onDone, onError }) {
  async function skip(seconds) {
    try {
      const rpc = new JsonRpcProvider(LOCAL_RPC);
      await rpc.send("evm_increaseTime", [seconds]);
      await rpc.send("evm_mine", []);
      await onDone();
    } catch {
      onError("Could not reach the local node at " + LOCAL_RPC + ". Is `npx hardhat node` running?");
    }
  }
  return (
    <div className="panel devtools">
      <h2>Demo clock</h2>
      <p className="muted small">Local network only. Chain time: {fmtDate(now)}</p>
      <div className="btnrow">
        <button onClick={() => skip(3600)}>+1 hour</button>
        <button onClick={() => skip(86400)}>+1 day</button>
        <button onClick={() => skip(3 * 86400)}>+3 days</button>
        <button onClick={() => skip(8 * 86400)}>+8 days</button>
      </div>
    </div>
  );
}
