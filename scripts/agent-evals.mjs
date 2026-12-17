// Automatic tests of the customer AI assistant. Runs every case of evals/agent-cases.json against a deployed portal
// (staging first), as a TEST customer, and writes evals/last-report-<env>.md. The result shows on the management
// dashboard (Staff → Customer assistant → Quality and cost).
//
//   node --env-file=.env.staging.local scripts/agent-evals.mjs staging
//   node --env-file=.env.production.local scripts/agent-evals.mjs production
//   ... add a case id to run only that case: scripts/agent-evals.mjs staging lithium
import { readFileSync, writeFileSync } from 'node:fs';

const TARGETS = {
  staging: { url: 'https://staging.flexlogistics.pro', email: 'delivered@resend.dev' },
  production: { url: 'https://client.flexlogistics.pro', email: 'delivered+fxlprod@resend.dev' },
};
const [env = 'staging', only] = process.argv.slice(2);
const target = TARGETS[env];
if (!target) { console.error(`unknown target ${env}: staging | production`); process.exit(1); }
if (!process.env.CRON_SECRET) { console.error('CRON_SECRET missing: run with --env-file'); process.exit(1); }

const cases = JSON.parse(readFileSync(new URL('../evals/agent-cases.json', import.meta.url), 'utf8')).filter((c) => !only || c.id === only);
const post = async (body) => {
  const r = await fetch(`${target.url}/api/agent/eval`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.CRON_SECRET}` }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
};

const rows = [];
for (const c of cases) {
  const start = Date.now();
  let res;
  try { res = await post({ email: target.email, ...c }); } catch (e) { res = { pass: false, checks: [String(e.message)], judge: '', tools: [], reply: '' }; }
  rows.push({ c, res, s: Math.round((Date.now() - start) / 1000) });
  console.log(`${res.pass ? 'PASS' : 'FAIL'}  ${c.id.padEnd(16)} ${res.pass ? '' : [...res.checks, res.judge].filter(Boolean).join(' | ')}`);
}
const passed = rows.filter((r) => r.res.pass).length;
console.log(`\n${passed}/${rows.length} passed`);

const md = [`# Customer assistant tests: ${env}`, '', `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${passed}/${rows.length} passed`, '',
  ...rows.flatMap(({ c, res, s }) => [`## ${res.pass ? '✅' : '❌'} ${c.id} (${s}s)`, '', `- Customer: ${c.messages.join(' / ')}`, `- Expected: ${c.rubric}`, `- Tools: ${res.tools?.join(', ') || 'none'}`,
    ...(res.checks?.length ? [`- Checks failed: ${res.checks.join('; ')}`] : []), `- Judge: ${res.judge}`, '', '> ' + (res.reply || '(no answer)').replace(/\n/g, '\n> '), ''])].join('\n');
writeFileSync(new URL(`../evals/last-report-${env}.md`, import.meta.url), md);
if (!only) await post({ summary: `${passed}/${rows.length} ${env}` }).catch(() => {});
process.exit(passed === rows.length ? 0 : 1);
