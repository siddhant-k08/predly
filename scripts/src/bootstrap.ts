import { generateKeyPairSigner, lamports, type Address } from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getInitializeMint2Instruction,
  getMintSize,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  adminMintIx,
  fetchMaybeConfig,
  findAta,
  getInitializeInstructionAsync,
  getProtocolAddresses,
  loadPool,
  loadProtocol,
  lpDepositIx,
  USD,
} from "@solpred/sdk";
import { getProgramDerivedAddress, getAddressEncoder, address } from "@solana/kit";
import { loadKeypairSigner } from "@solpred/common";
import { arg, context, readDeployments, saveDeployment, send, solBalance } from "./lib";

const BPF_LOADER_UPGRADEABLE = address("BPFLoaderUpgradeab1e11111111111111111111111");

async function main() {
  const { env, rpc, admin, operator } = await context();
  const priceSigner = await loadKeypairSigner(env.priceSignerKeypair);
  const sponsor = await loadKeypairSigner(env.sponsorKeypair);
  if (priceSigner.address === operator.address || sponsor.address === operator.address) {
    throw new Error("the price signer and the sponsor must each have a key of their own, not the operator's (run `pnpm keys`)");
  }
  const seedUsd = BigInt(arg("seed", "200000")!);
  const operatorSol = Number(arg("operator-sol", env.cluster === "devnet" ? "1" : "20"));
  const sponsorSol = Number(arg("sponsor-sol", env.cluster === "devnet" ? "1" : "20"));
  const addrs = await getProtocolAddresses(env.programId);
  console.log(`cluster ${env.cluster}  rpc ${env.rpcUrl}`);
  console.log(`program ${env.programId}\nadmin   ${admin.address}\noperator ${operator.address}`);
  console.log(`admin SOL ${await solBalance(rpc, admin)}`);

  const existing = await fetchMaybeConfig(rpc, addrs.config);
  let usdcMint: Address;
  if (existing.exists) {
    usdcMint = existing.data.usdcMint;
    console.log(`config already initialized (usdc mint ${usdcMint}), skipping init`);
  } else {
    const mint = await generateKeyPairSigner();
    const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(getMintSize())).send();
    await send(rpc, admin, [
      getCreateAccountInstruction({
        payer: admin,
        newAccount: mint,
        lamports: rent,
        space: getMintSize(),
        programAddress: TOKEN_PROGRAM_ADDRESS,
      }),
      getInitializeMint2Instruction({ mint: mint.address, decimals: 6, mintAuthority: addrs.mintAuthority }),
    ], "create test USDC mint");
    usdcMint = mint.address;

    const treasury = await findAta(admin.address, usdcMint);
    await send(rpc, admin, [
      await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner: admin.address, mint: usdcMint }),
    ], "create treasury ATA");

    const [programData] = await getProgramDerivedAddress({
      programAddress: BPF_LOADER_UPGRADEABLE,
      seeds: [getAddressEncoder().encode(env.programId)],
    });
    await send(rpc, admin, [
      await getInitializeInstructionAsync(
        {
          admin,
          usdcMint,
          treasury,
          programData,
          params: {
            operator: operator.address,
            priceSigner: priceSigner.address,
            maxLeverageBps: 40_000,
            entryMarginBps: 2_500,
            marginSteps: [
              { withinSecs: 86_400, marginBps: 3_333 },
              { withinSecs: 3_600, marginBps: 5_000 },
              { withinSecs: 900, marginBps: 6_666 },
            ],
            oiMarginStartBps: 2_500,
            oiMarginAddonBps: 2_500,
            maintMarginBps: 2_000,
            openFeeBps: 10,
            profitFeeBps: 1_000,
            protocolShareBps: 3_000,
            holdingFeeBpsPerDay: 5,
            marketCapBps: 500,
            maxPriceAgeSecs: 30,
            settleWindowSecs: 3_600,
            closingWindowSecs: 600,
            liqFloor: 0,
            liqFloorEntryBps: 1_500,
            liqTargetBps: 4_000,
            liqPenaltyBps: 2_500,
            liqMinRemainingBps: 1_000,
            liqMinPartialValue: 10n * USD,
            liqPartial: true,
            insuranceFeeBps: 1_000,
            insurancePenaltyBps: 5_000,
            minMargin: USD,
            faucetDailyLimit: 1_000n * USD,
            sideCapBps: 0,
            minHoldSecs: 0,
            minOpenPrice: 20_000,
            maxOpenPrice: 980_000,
          },
        },
        { programAddress: env.programId },
      ),
    ], "initialize");
    saveDeployment(env.cluster, {
      programId: env.programId,
      usdcMint,
      admin: admin.address,
      operator: operator.address,
      treasury,
      createdAt: new Date().toISOString(),
    });
  }

  for (const [name, who, want] of [["operator", operator, operatorSol], ["sponsor", sponsor, sponsorSol]] as const) {
    const have = await solBalance(rpc, who);
    if (have < want) {
      const top = BigInt(Math.round((want - have) * 1e9));
      await send(rpc, admin, [
        getTransferSolInstruction({ source: admin, destination: who.address, amount: lamports(top) }),
      ], `fund ${name} with ${(Number(top) / 1e9).toFixed(3)} SOL`);
    } else {
      console.log(`${name} has ${have} SOL`);
    }
  }

  const protocol = await loadProtocol(rpc, env.programId);
  const pool = await loadPool(rpc, env.programId);
  const target = seedUsd * USD;
  if (pool.lpAssets < target) {
    const amount = target - pool.lpAssets;
    const adminUsdc = await findAta(admin.address, protocol.usdcMint);
    await send(rpc, admin, [
      await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner: admin.address, mint: protocol.usdcMint }),
      await adminMintIx(protocol, { admin, destination: adminUsdc, amount }),
      await lpDepositIx(protocol, { payer: admin, owner: admin, amount }),
    ], `seed pool with ${Number(amount) / 1e6} USDC`);
  } else {
    console.log(`pool already holds ${Number(pool.lpAssets) / 1e6} USDC`);
  }

  const after = await loadPool(rpc, env.programId);
  console.log(`\npool: lp_assets ${Number(after.lpAssets) / 1e6}  reserved ${Number(after.reserved) / 1e6}  vault ${Number(after.vaultBalance) / 1e6}`);
  console.log("deployment:", readDeployments()[env.cluster] ?? "(initialized earlier)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
