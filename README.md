# CENSUM

Many pools on Robinhood Chain quote in USDG, and it is easy to assume that one USDG is one dollar. CENSUM checks that assumption where trades actually happen: for each registered Uniswap pool it reads the pool's own time-weighted price, turns it into dollars with a Chainlink USD feed whose age is checked, and shows how far one USDG is from $1 in that pool, with the pool's depth beside it. Anyone can write that reading on chain with the CensumRecorder contract, which computes the price itself, so a reading cannot carry a number the caller chose.

CENSUM shows what one USDG actually buys in each pool, minute by minute, and anyone can write the reading on chain.

## Read this before anything else

This repository is the working code behind https://censum.xyz.

- **What runs today.** The board (`/board`): five recorded pools with their 15-minute average USDG price, the feed and its age, the USDG each pool holds, a liquidity-weighted figure and minute charts; four Uniswap v4 pools shown for comparison. The one-click check on the home page: your browser reads the pools and feeds and does the recorder's arithmetic itself, no wallet.
- **Live data.** Everything is read from Robinhood Chain (chain id 4663) through its public RPC: Uniswap v3 `observe()`, Uniswap v2 cumulative prices, the v4 PoolManager's storage, Chainlink feeds, USDG balances, and swap logs for the charts. No price API is used.
- **The contract.** CensumRecorder is written and tested (unit, hostile, fuzz, invariant and mainnet-fork tests) and **deployed on Robinhood Chain**, with its source verified on the explorer. Anyone can write a reading; where none exists yet, the site says so.
- **Planned, not built.** At least seven days of readings every 15 minutes from the team's keeper (the script is in `keeper/`), per-pool history pages from those readings, and the token features (Concept): depeg notifications and a higher-volume API paid in $CENSUM.
- **What nothing here claims.** A reading is about a pool at one block. It is not a statement about the issuer's reserves, a reading near $1 is not a safety guarantee, and $CENSUM has no promised value. Data, not advice.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/board`, `/pool/[a]`, `/pools`, `/method`, `/evidence`, `/roadmap`, `/token`) and API routes (`/api/board`, `/api/series`, `/api/readings`, `/api/proof`, `/api/health`, `/api/rpc`). |
| `src/components/` | Interface: the night-globe hero, the one-click check, the board, charts, the record button, the wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `chainfacts.ts` (every chain address the site reads, the routes, the v4 pools), `contracts.ts` (deployment and parameters). |
| `src/lib/` | Price arithmetic shared with the contract (`peg.ts`), server reads (`server/`), the hardened RPC relay, rate limits, and their tests. |
| `contracts/` | `src/CensumRecorder.sol` and Foundry tests: unit, hostile, math fuzz, invariants, mainnet fork. |
| `keeper/` | The keeper script that records every route about every 15 minutes, and its route list. |
| `scripts/` | `verify-deployment`, artifact builder, explorer verification kit, local fork deploy, end-to-end browser run, brand art. |
| `public/` | Brand art (`.webp`) and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
# mainnet fork (needs the chain's RPC):
forge test --match-contract Fork --fork-url https://rpc.mainnet.chain.robinhood.com --evm-version cancun
```

### What was checked for this snapshot

14 Dec 2026 (UTC), Node.js 25.8, forge 1.5.1: `npm run typecheck` exit 0; `npm test` 45 pass / 0 fail; `next build` 23 routes; `forge test --no-match-contract Fork` 42 passed (31 recorder unit and hostile tests, 7 math fuzz and known-value tests, 4 invariants); mainnet-fork suite 7 passed. Browser end-to-end run (32 checks passed) on a local fork of Robinhood Chain with an injected wallet: deploy, one-click check, connect and add the chain, record a v3 reading, a refused second reading, the v2 checkpoint flow, menu and disconnect, and layout at 360–1440 px. 18 Dec 2026 (UTC), from a clean copy of this repository after `npm ci`: `npm run typecheck` exit 0; `npm test` 45 pass / 0 fail; `npm run build` exit 0; `forge test --no-match-contract Fork` 42 passed; `verify-deployment` passed every check against the deployed contract on Robinhood Chain.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7300. Everything works with no configuration: reads go to the chain's public RPC. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (a 32-character WalletConnect project id) the WalletConnect row in the wallet dialog says "Not configured on this site yet"; browser wallets still work.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| CensumRecorder | `0xf533fd964f694e36128f9efa11f61f922117e851` | [Blockscout](https://robinhoodchain.blockscout.com/address/0xf533fd964f694e36128f9efa11f61f922117e851) |

`record(pool)` is open to anyone and takes only a pool address from the recorder's list. The contract reads the pool's average price (v3 `observe` over 15 minutes, or the v2 cumulative price since its stored checkpoint) and the quote token's Chainlink USD feed, refuses a feed that is non-positive, dated in the future or older than the route allows, and emits a `Reading` with the price, the feed answer and time, and the USDG the pool holds. One reading per pool every 10 minutes unless the price moved at least 0.25%. If any call to the pool or the feed fails, including for lack of gas, the whole transaction reverts and nothing is written. A curator can only queue route changes (a canonical Uniswap pool that holds USDG, or a new feed or window) behind a 48-hour public timelock that anyone then executes; the curator cannot write or delete readings, remove a pool or pause, and can hand the role over or give it up. No fee, no upgrade path, no funds held.

## Verify a deployment

```
npm run verify-deployment -- --recorder 0x… --tx 0x…
```

The script checks the chain id, that the creation transaction carries this repository's compiled bytecode and created that address, that the constructor arguments equal the site's configuration, that the deployed runtime equals this creation code run with the same arguments, the fixed parameters, and that every route answers. It prints PASS or FAIL per check and exits non-zero on any failure.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Chain RPC only.** Board reads are cached 15 seconds, swap logs for charts are extended every 20 seconds, readings every 30 seconds. A value the RPC does not answer is shown as "—" with the reason.
- **Feed lag.** The ETH and cbBTC feeds update on a 0.5% move or every 24 hours, so a pool can read about 0.5% off from feed lag alone, the same size as the warning band.
- **Thin pools.** Pools under 25,000 USDG are marked; the single figure weights each pool by its USDG.
- **Left out on purpose.** Same-transaction round trips (in and out of one pool in one transaction) are left out of every chart and volume figure for v2, v3 and v4 pools and counted under each chart. v4 pools have no built-in price history, so they are shown at spot and never recorded. Equity-token pools are not routed: their feeds follow market hours and the token can trade at its own premium to the share.

## Token

$CENSUM is the CENSUM token on Robinhood Chain. Contract address: `0xCA0c020E9F94643e2EFBb271F93A9a0927E32495` (also on https://censum.xyz/token). Any other address is not ours. It has no promised value. Token features (Concept, not built): depeg notifications and a higher-volume API paid in $CENSUM; the board, the one-click check and `record()` stay free.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`), or build the `Dockerfile` (it serves on port 3000 with a health check on `/api/health`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Server-side RPC (otherwise the public RPC) | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Browser read fallback | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Shared rate-limit store (otherwise in memory) | `https://…` / token |

3. After the deploy: `/` and `/board` return 200, `/api/health` returns JSON with `"ok": true`.
4. Contract: deploy `CensumRecorder(usdg, v3Factory, v2Factory, curator, genesis[])` with the values in `src/config/contracts.ts` (`PARAMS`), put the address, block and transaction in `DEPLOYED`, then run `npm run verify-deployment`.
5. Keeper: `CENSUM_RECORDER=0x… CENSUM_KEEPER_KEY_PATH=/path/to/key node keeper/keeper.mjs` (`--dry-run` first). The key file holds only `0x` + 64 hex characters.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test --no-match-contract Fork` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the API routes, the RPC relay and transaction building are in scope; wallets, RPC providers, explorers, Uniswap, Chainlink and USDG itself are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Shipped third-party files: the Inter and JetBrains Mono fonts (SIL Open Font License, texts in `src/fonts/`) and wallet logos in `public/wallets/` (owned by their projects, used only to identify the wallet). npm dependencies keep their own licenses. The CENSUM name, logo and artwork belong to the project and are not licensed for reuse as a brand.
