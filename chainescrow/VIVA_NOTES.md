# Viva notes

**What does the contract do?** Holds the client's ether per job and releases it only by the rules in the README table. Nobody, including the deployer, can withdraw funds outside those rules.

**Why update status before sending ether?** Checks-effects-interactions. If the receiver is a contract that calls back into us, the job is already COMPLETED or REFUNDED, so a second call reverts. We also use OpenZeppelin `ReentrancyGuard` (`nonReentrant`). The test "reentrancy protection" shows a malicious freelancer contract being blocked.

**Why `call{value:}` and not `transfer`?** `transfer` forwards only 2300 gas and can break with contract wallets. `call` forwards what is needed; safety comes from the guard and the ordering, and we check the return value.

**How does the contract know who is calling?** `msg.sender`, recovered from the transaction signature. MetaMask signs with the private key, so nobody can act as another address.

**Why only hashes on-chain?** Storing text or files costs a lot of gas. A keccak256 hash is 32 bytes and anyone can recompute it from the file to check it was not changed (the "Check a file or text" box in the UI does this).

**How are deadlines enforced?** `block.timestamp` comparisons. Miners can nudge timestamps by seconds, so the rules use hours and days, not seconds.

**What is not solved?** Quality disputes (no arbitration in v1), a bug in a deployed contract is permanent, gas costs, a freelancer who accepts and disappears (the client waits for the deadline), transactions cannot be reversed.

**Why a local network?** Free, instant blocks, and time can be moved forward to demo the deadline rules. Sepolia behaves the same but needs faucet ETH and real waiting.

**Test coverage:** 21 tests: happy path, every refund rule using time travel, wrong caller and wrong status for each function, double approval, double refund, double claim, events, balances, reentrancy.
