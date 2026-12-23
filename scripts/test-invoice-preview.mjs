// node -r tsx/cjs scripts/test-invoice-preview.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID, randomBytes } from 'node:crypto';
const load = createRequire(import.meta.url);
const stub = (path, exports) => { load.cache[load.resolve(path)] = { loaded: true, exports }; };
stub('server-only', {});
const invoiceId = randomUUID(), customerId = randomUUID(), email = 'invoice@example.test';
process.env.AUTH_SECRET = randomBytes(32).toString('hex');
process.env.PORTAL_URL = 'https://example.test';
process.env.RESEND_API_KEY = 'stub';
const sent = [];
globalThis.fetch = async (_, req) => { sent.push(JSON.parse(req.body)); return new Response('ok'); };
stub('@/modules/notify/overrides', { loadNotifyCtx: async () => ({ templates:{}, stageLabels:{ar:{},en:{}},statusLabels:{} }) });
stub('@/modules/notify/repo', {notifyRepo:{
  claim: async () => ['invoice.issued','payment.received','warehouse.mismatch','shipment.stage'].map((event,i)=>({
    id:i+1,event,channel:'email',payload:{customerId,invoiceId,invoiceNo:'TEST',items:[{ar:'بند تجريبي',amount:15}],receiptNo:'WR-7',goodsMatch:'mismatch',customerReason:'كرتون ناقص',matchNote:'PRIVATE',supplier:'<abc>',carrier:'TestCarrier',total:15,currency:'USD'},
  })),
  recipient: async () => ({id:customerId, email, fullName:'Test', status:'active', locale:'ar'}),
  markSent: async () => {},
}});
const { flushOutbox } = load('@/modules/notify/sender');
const { validPreview } = load('@/modules/billing/preview');
assert.equal((await flushOutbox()).sent,4);
for(const [i,field] of [[0,'بند تجريبي'],[2,'كرتون ناقص'],[2,'WR-7'],[3,'TestCarrier']]) {
  for(const body of [sent[i].html,sent[i].text]) {
    assert.ok(body.includes(field) && body.indexOf(field)<body.indexOf('افتح في البوابة'),field);
    assert.ok(!body.includes('PRIVATE'));
  }
}
assert.ok(sent[2].html.includes('&lt;abc&gt;'));
const url = sent[0].text.split('\n').find(line=>line.includes('?preview='));
assert.equal(new URL(url).pathname,'/ar/invoices/'+invoiceId+'/print');
assert.ok(sent[0].html.includes(url));
assert.ok(sent[0].html.includes('افتح في البوابة'));
assert.ok(sent[0].html.includes('معاينة الفاتورة PDF'));
assert.ok(!sent[1].html.includes('preview='));
const token = new URL(url).searchParams.get('preview');
assert.ok(validPreview(token,invoiceId,customerId,email));
assert.ok(!validPreview(token,randomUUID(),customerId,email));
assert.ok(!validPreview(token,invoiceId,randomUUID(),email));
assert.ok(!validPreview(token,invoiceId,customerId,'other@example.test'));
assert.ok(!validPreview(token+'1',invoiceId,customerId,email));
Date.now = () => Number(token.split('.')[0])+1;
assert.ok(!validPreview(token,invoiceId,customerId,email));
console.log('PASS: both buttons, invoice-only preview, invoice, customer, email, tamper and expiry checks');
