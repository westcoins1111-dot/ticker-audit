# Ticker Audit

A treasury CSV says “USDC” three times. One token is Circle’s native Solana USDC, another uses the same ticker for a different mint, and the last line has no address. Ticker Audit investigates each line, produces a correction note and asks for missing evidence.

[Open the live reviewer](https://westcoins1111-dot.github.io/ticker-audit/) · [Download the sample CSV](sample.csv)

## Try the case

The [five-case decision scorecard](https://westcoins1111-dot.github.io/ticker-audit/#scorecard) runs the production decision engine against the archived native and alternate mints, the sample row without an address, a simulated expired price, and a simulated dual-RPC outage. Each case checks both the decision and its contribution to the subtotal. It measures reproducibility on these inputs. It does not estimate field accuracy.

1. Open the reviewer. The recorded case has one included balance, one excluded mint and one source request. Its native USDC subtotal is **$9,996.81**.
2. Select **Imported allocation**. The alternate mint’s indicative DEX value is about **$0.04** for the illustrative 10,000 tokens. Expand **Evidence and agent actions** for source URLs.
3. Select **Unlabeled deposit**. Choose **Use sample reply** and **Recheck line**. The correction receipt records the original and supplied mint, decision, source reference, and **+$9,996.81** change to the subtotal. The recorded subtotal becomes **$19,993.62**. The sample reply is fictional, as are the quantities and row labels.
4. Choose **Export evidence** for row decisions, observations, timestamps, the action trail and the correction note. Each recheck event contains a before-and-after record, the evidence timestamps and source links. A fresh live audit in the same case retains its correction history. Choose **Import CSV** to review a new batch using live sources. Use **Run live audit** for a fresh observation. Prices may differ from the saved case.

![Recorded treasury review](docs/review.png)
![Alternate mint and evidence links](docs/collision.png)
![Reconciliation after the missing address is supplied](docs/rechecked.png)

## How the agent works

The scope is native USDC on Solana mainnet. The evidence determines the next action. Missing mints trigger a source request. Valid addresses trigger registry and finalized account checks. Verified mint accounts trigger exact-address quotes. Another mint without a CoinGecko contract quote triggers a secondary GeckoTerminal lookup. A response from the bookkeeper resumes only the held line. Registered prices older than 15 minutes at the observation time require review. The agent reads public data and cannot sign transactions.

The model writes a candidate correction from the verified decisions. The renderer selects a supported clause for each decision using lexical overlap with the candidate. This constrains the wording and keeps the model away from valuation, identity and arithmetic. The default example contains labeled, recorded Qwen2.5-1.5B drafts. **Draft with on-device AI** runs flan-t5-small on the current case in a browser worker. Its first use downloads about 95 MB of model weights plus the runtime. If the writer is unavailable, the evidence-backed findings remain accessible. The model receives decision instructions only. Labels, balances and addresses are not sent to a hosted model.

## How CoinGecko API is used

The agent resolves `usd-coin` to its Solana mint through the CoinGecko asset registry and checks it against Circle’s published native mint. It requests USD price and update time through `/simple/token_price/solana` **by mint**. The verified native subtotal sums eligible row values rounded to cents. Another mint’s GeckoTerminal price is an indication, not a native USDC balance or a guarantee of executable value. The captured December 13 case also includes Jupiter’s discovery count of 14 distinct exact-symbol hits. Search counts and names are not identity evidence.

## How Solana is used

The agent calls mainnet `getMultipleAccounts` with finalized commitment and parsed encoding. It checks the token program, mint type, decimal precision and slot. It deduplicates mint addresses within each batch. Provider or registry failures hold affected lines. Only public addresses are sent to the RPC and pricing providers. Quantities and row labels stay in the browser. The import is a user-supplied report, not proof that an owner holds the stated quantities.

## Run locally

With Node 20 or newer, run `node --test`, then `node audit.mjs --replay` to reproduce the snapshot. Use `node audit.mjs --live --csv sample.csv` for a fresh report. For the web UI serve this folder with `python -m http.server 8000` and open `http://localhost:8000`. No build step or API key is required. Public endpoints can rate-limit.

For fresh CLI model inference, start Ollama, run `ollama pull qwen2.5:1.5b`, then `node audit.mjs --live --csv sample.csv --ai`. The optional model setting is in [.env.example](.env.example). The CLI prints the evidence packet and draft. The original prototype is available through the same replay and live commands. Using `--capture` intentionally replaces the local observation file.

Built in December 2026 as a separate entry in the CoinGecko Long Tail AI Agents track. The example uses public observations and fictional report lines. The application has no connection to the tokens’ issuers.

[CoinGecko API](https://www.coingecko.com/en/api) · [Circle’s native mint registry](https://developers.circle.com/stablecoins/usdc-contract-addresses) · [Solana RPC](https://solana.com/docs/rpc/http/getmultipleaccounts) · [Browser writer](https://huggingface.co/Xenova/flan-t5-small)
