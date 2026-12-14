import { runScorecard } from './scorecard.mjs';

const status = document.getElementById('scoreStatus');
try {
  const response = await fetch('./example.json');
  if (!response.ok) throw Error('Missing sample');
  const results = await runScorecard(await response.json());
  const body = document.getElementById('scoreRows');
  for (const result of results) {
    const row = body.insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = result.name;
    row.append(label);
    row.insertCell().textContent = result.expected;
    const decision = row.insertCell();
    decision.textContent = result.observed;
    const amount = document.createElement('small');
    amount.textContent = result.cents === null ? 'No value included' : '$' + (result.cents / 100).toLocaleString('en-US', {minimumFractionDigits: 2});
    decision.append(amount);
    const evidence = row.insertCell();
    evidence.textContent = result.source + '. ' + result.reason;
    if (!result.passed) row.insertCell().textContent = 'Review mismatch';
  }
  status.textContent = results.filter(result => result.passed).length + ' of ' + results.length + ' matched the expected decision and subtotal contribution.';
} catch {
  status.textContent = 'The saved evidence could not be loaded to run the scorecard.';
}
