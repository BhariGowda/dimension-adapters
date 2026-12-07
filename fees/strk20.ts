import { FetchOptions, SimpleAdapter } from "../adapters/types";
import ADDRESSES from "../helpers/coreAssets.json";
import { CHAIN } from "../helpers/chains";
import { getStarknetBlockRange, getStarknetEvents, STARKNET_TRANSFER_SELECTOR } from "../helpers/starknet";

// STRK20 shielded pool on Starknet (docs.starknet.io/build/starknet-privacy/overview).
// Every pool transaction pays a fixed STRK fee (get_fee_amount, 4.5 STRK now, set by FeeAmountSet) to the
// pool's fee collector (get_fee_collector). The collector was 0x0391b954...d24e1 from block 9079297 and is
// 0x00d79041...49e77 since block 9477439 (FeeCollectorSet txs 0x6c183f61...ba510 and 0x16584fcb...2446a).
// Checked over blocks 19089591-19119591: 32 pool transactions, 32 STRK transfers of 4.5 into the collector,
// all in those same transactions. Only transfers in a transaction that also emits a pool event are counted.
const POOL = "0x040337b1af3c663e86e333bab5a4b28da8d4652a15a69beee2b677776ffe812a";
const FEE_COLLECTORS = [
  "0x0391b954a6cd0773410682be555f3730e1cf0c8b9855b7d7d012a814de5d24e1",
  "0x00d79041634625e5288296fbc648088788710ba44903a3a49468a66567749e77",
];
const POOL_FEES = "Pool transaction fees";

const fetch = async (options: FetchOptions) => {
  const dailyFees = options.createBalances();
  const { fromBlock, toBlock } = await getStarknetBlockRange(options);
  if (fromBlock > toBlock) return { dailyFees, dailyUserFees: dailyFees, dailyRevenue: dailyFees, dailyProtocolRevenue: dailyFees };

  const [poolEvents, feeTransfers] = await Promise.all([
    getStarknetEvents({ fromBlock, toBlock, address: POOL, keys: [] }),
    getStarknetEvents({
      fromBlock,
      toBlock,
      address: ADDRESSES.starknet.STRK,
      keys: [[STARKNET_TRANSFER_SELECTOR], [], FEE_COLLECTORS],
    }),
  ]);
  const poolTxs = new Set(poolEvents.map((e) => BigInt(e.transaction_hash)));
  for (const { transaction_hash, data } of feeTransfers) {
    if (!poolTxs.has(BigInt(transaction_hash))) continue;
    const amount = BigInt(data[0]) + (BigInt(data[1]) << 128n);
    dailyFees.add(ADDRESSES.starknet.STRK, amount, POOL_FEES);
  }

  return { dailyFees, dailyUserFees: dailyFees, dailyRevenue: dailyFees, dailyProtocolRevenue: dailyFees };
};

const methodology = {
  Fees: "A fixed STRK fee paid on every STRK20 pool transaction (4.5 STRK now, changeable by governance). Starknet gas is not included.",
  UserFees: "Users pay the fixed STRK fee on each pool transaction, directly or through a paymaster that takes it from their notes.",
  Revenue: "The whole fee goes to the pool's fee collector.",
  ProtocolRevenue: "The whole fee goes to the pool's fee collector.",
};

const breakdownMethodology = {
  Fees: { [POOL_FEES]: "STRK transferred to the pool's fee collector in transactions that also emit a pool event." },
  UserFees: { [POOL_FEES]: "Paid by the user sending the pool transaction." },
  Revenue: { [POOL_FEES]: "Kept by the fee collector." },
  ProtocolRevenue: { [POOL_FEES]: "Kept by the fee collector." },
};

const adapter: SimpleAdapter = {
  version: 2,
  pullHourly: true,
  fetch,
  chains: [CHAIN.STARKNET],
  start: "2026-04-20", // first pool event at block 9023083
  methodology,
  breakdownMethodology,
};

export default adapter;
