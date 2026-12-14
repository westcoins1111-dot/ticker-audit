import { decide, labels, NATIVE, observe, parseCsv, sampleCsv, sources } from './engine.mjs';

export async function runScorecard(recorded) {
  const [nativeRow, otherRow, missingRow] = parseCsv(sampleCsv);
  const stale = structuredClone(recorded);
  const mint = stale.mints.find(mint => mint.mint === NATIVE);
  mint.coinGeckoQuote.last_updated_at = Math.floor(Date.parse(stale.observedAt) / 1000) - 901;

  // Replay the registry and exercise the normal provider fallback with both RPCs offline.
  const rpcCalls = [];
  const unavailable = await observe([nativeRow], () => {}, async (url, options) => {
    if (url === sources.coin) return { platforms: { solana: recorded.coinGeckoUsdcMint } };
    if (options?.method !== 'POST') throw Error('Unexpected price request');
    rpcCalls.push(new URL(url).hostname);
    throw Error('Simulated offline RPC');
  });
  const cases = [
    ['Native USDC', nativeRow, recorded, 'included', 999681, 'Recorded mint account and contract price'],
    ['Same ticker, different mint', otherRow, recorded, 'excluded', null, 'Recorded alternate mint and DEX quote'],
    ['Address omitted', missingRow, recorded, 'missing', null, 'Sample CSV with an empty mint field'],
    ['Expired quote', nativeRow, stale, 'held', null, 'Simulated quote age of 901 seconds'],
    ['Both RPCs offline', nativeRow, unavailable, 'held', null, 'Simulated failures at ' + rpcCalls.join(' and ')],
  ];
  return cases.map(([name, row, evidence, expected, expectedCents, source]) => {
    const observed = decide(row, evidence);
    return {
      name, source, expected: labels[expected], observed: labels[observed.code],
      reason: observed.reason, cents: observed.cents,
      passed: observed.code === expected && observed.cents === expectedCents,
    };
  });
}
