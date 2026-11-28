const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const Escrow = await hre.ethers.getContractFactory("ChainEscrow");
  const escrow = await Escrow.deploy();
  await escrow.waitForDeployment();
  const address = await escrow.getAddress();
  const network = await hre.ethers.provider.getNetwork();

  // Copy address + ABI into the frontend so it always talks to the latest deployment
  const artifact = await hre.artifacts.readArtifact("ChainEscrow");
  const out = {
    address,
    chainId: Number(network.chainId),
    abi: artifact.abi,
  };
  const target = path.join(__dirname, "..", "..", "frontend", "src", "contract.json");
  fs.writeFileSync(target, JSON.stringify(out, null, 2));

  console.log("ChainEscrow deployed to:", address);
  console.log("Chain ID:", out.chainId);
  console.log("Address and ABI written to frontend/src/contract.json");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
