# ChainEscrow

Decentralized freelance escrow dApp. A Solidity contract holds the client's ether and releases it by fixed rules.
Stack: Solidity 0.8.24, Hardhat, OpenZeppelin, React (Vite), ethers.js v6, MetaMask.

```
chainescrow/
  blockchain/   Solidity contract, tests, deploy script
  frontend/     React app (reads the contract address + ABI from src/contract.json)
```

## Setup (Windows PowerShell)

Needs Node.js 18 or newer and the MetaMask browser extension.

```powershell
# 1. install both projects
cd blockchain; npm install; cd ..
cd frontend;   npm install; cd ..

# 2. run the contract tests
cd blockchain
npm test
```

## Run the app (three terminals)

```powershell
# Terminal 1: local blockchain (keep it running)
cd blockchain
npm run node

# Terminal 2: deploy the contract (writes address + ABI into frontend/src/contract.json)
cd blockchain
npm run deploy

# Terminal 3: frontend
cd frontend
npm run dev
```

Open http://localhost:5173.

## MetaMask setup (once)

1. Add a network: RPC URL `http://127.0.0.1:8545`, chain ID `31337`, symbol `ETH`. (The app's "Switch to Hardhat Local" button does this for you.)
2. Import two accounts using private keys printed by Terminal 1. Use one as the client and one as the freelancer.
   These keys are public test keys. Never use them on a real network.

## Demo script

1. Client: New job, 0.5 ETH, deposit right away. The "Held in escrow" number goes up.
2. Switch MetaMask to the freelancer account, open the job, Accept job.
3. Freelancer: paste the delivery text (or pick a file) and Submit work.
4. Switch to the client, Approve and pay. The freelancer receives the ETH.
5. Refund path: create another job, accept it as the freelancer, use "+8 days" in the Demo clock panel, then the client clicks Claim refund.
6. Silent client path: submit work, use "+3 days", then the freelancer clicks Claim payment.
7. Open the Transactions tab to show every event recorded on the chain.

## Troubleshooting

- "Nonce too high" or a transaction that never confirms after restarting the node:
  MetaMask > Settings > Advanced > Clear activity tab data, for each account.
- "Contract not found": you restarted the node. Run `npm run deploy` again and reload the page.
- Job descriptions are kept in the browser's localStorage (only the hash is on-chain), so they show only in the browser that created the job.

## Contract rules (ChainEscrow.sol)

| Function | Who | When |
|---|---|---|
| createJob | anyone | any time; job is OPEN |
| fundJob (payable) | client | OPEN, exact amount; becomes FUNDED |
| acceptJob | any non-client | FUNDED, before the deadline; becomes ACCEPTED |
| submitWork | accepted freelancer | ACCEPTED, before the deadline; becomes SUBMITTED |
| approveWork | client | SUBMITTED; pays the freelancer, COMPLETED |
| refundJob | client | FUNDED (nobody accepted), or ACCEPTED after the deadline; REFUNDED |
| claimPayment | freelancer | SUBMITTED and the review period has passed; COMPLETED |

Deviations from the synopsis wording: the job title is stored on-chain as a short string (so the UI can list jobs without a backend),
and `claimPayment` is the function for the "client did not respond" rule.
