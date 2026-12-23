// Run from fxl-portal: node -r tsx/cjs scripts/test-whatsapp-webhook.mjs
// Public test strings only. No .env loading, customer data, external services or persistent database.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);
const stub = (name, exports) => { load.cache[load.resolve(name)] = { loaded: true, exports }; };
stub('server-only', {});
const schema = load('@/db/schema');
const pg = new (load('@electric-sql/pglite').PGlite)();
const db = load('drizzle-orm/pglite').drizzle(pg, { schema });
let offline = false;
let dbCalls = 0;
stub('@/db', { schema, getDb: async training => {
  dbCalls++;
  assert.equal(training, false);
  if (offline) throw Error('Simulated outage');
  return db;
} });
const { GET, POST } = load('@/app/api/webhooks/whatsapp/route');
const worker = load('@/whatsapp-worker').default;
const url = 'https://fxl.invalid/api/webhooks/whatsapp';
const query = '?hub.mode=subscribe&hub.verify_token=fixture&hub.challenge=00042';
const get = (q = query) => GET(new Request(url + q));
const sign = body => 'sha256=' + createHmac('sha256', 'test-only').update(body).digest('hex');
const post = (body, signature = sign(body), headers = {}) => POST(new Request(url, {
  method: 'POST', body, headers: { ...headers, ...(signature ? { 'X-Hub-Signature-256': signature } : {}) },
}));
const value = {
  messaging_product:'whatsapp', metadata:{phone_number_id:'100'},
  messages:[{id:'wamid.private',type:'text',timestamp:'123456',from:'private-number',text:{body:'سرّي'}}],
  statuses:[{id:'wamid.out',status:'delivered',recipient_id:'private-number'}],
};
const change = v => ({field:'messages',value:v});
const payload = (...changes) => JSON.stringify({object:'whatsapp_business_account',entry:changes.map(c=>({changes:[c]}))},null,2);
const body = payload(change(value));
const rows = () => db.select().from(schema.auditLog);
try {
  await load('drizzle-orm/pglite/migrator').migrate(db,{migrationsFolder:'src/db/migrations'});
  let networkCalls = 0;
  globalThis.fetch = async () => { networkCalls++; throw Error('Unexpected fetch'); };
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  delete process.env.META_APP_SECRET;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  assert.equal((await get()).status,503);
  assert.equal((await post(body)).status,503);
  process.env.WHATSAPP_VERIFY_TOKEN='fixture';
  const verified=await get();
  assert.equal(verified.status,200);
  assert.equal(verified.headers.get('cache-control'),'no-store');
  assert.match(verified.headers.get('content-type'),/^text\/plain/);
  assert.equal(await verified.text(),'00042');
  assert.equal((await get(query.replace('fixture','wrong'))).status,403);
  assert.equal((await get(query.replace('subscribe','other'))).status,400);
  assert.equal((await get(query.split('&hub.challenge')[0])).status,400);
  assert.equal((await get(query+'&hub.verify_token=fixture')).status,400);
  console.log('PASS verification, exact plain-text challenge, fail-closed configuration');

  process.env.META_APP_SECRET='test-only';
  assert.equal((await post(body)).status,503);
  process.env.WHATSAPP_PHONE_NUMBER_ID='100';
  const isolated = { get HYPERDRIVE() { throw Error('Unexpected database access'); } };
  assert.equal(await (await worker.fetch(new Request(url + query), isolated)).text(), '00042');
  assert.equal((await worker.fetch(new Request(url + 'other'), isolated)).status, 404);
  assert.equal((await worker.fetch(new Request(url, { method:'PUT' }), isolated)).status, 405);
  assert.equal((await worker.fetch(new Request(url, { method:'POST', body }), isolated)).status, 403);
  console.log('PASS Cloudflare callback routing, verification and unsigned request rejection');
  for (const sig of [null,'sha256=invalid','sha256='+'0'.repeat(64),sign(body.trim()+' ')]) {
    assert.equal((await post(body,sig)).status,403);
  }
  assert.equal((await post('{')).status,400);
  assert.equal((await post('{}')).status,400);
  assert.equal((await post(payload(change({...value,messages:[{}]})))).status,400);
  assert.equal((await post(body,sign(body),{'content-length':'4000000'})).status,413);
  assert.equal((await post('x'.repeat(3*1024*1024+1))).status,413);
  assert.equal((await post(payload(change({...value,metadata:{phone_number_id:'999'}})))).status,200);
  assert.equal((await post(payload({field:'other',value:{}}))).status,200);
  assert.equal(dbCalls,0);
  console.log('PASS raw-byte signature checks, validation, size limits and phone filtering');

  offline=true;
  assert.equal((await post(body)).status,503);
  offline=false;
  assert.equal((await rows()).length,0);
  const batch=payload(change(value),change(value),change({...value,statuses:[
    {id:'wamid.out',status:'read'},{id:'wamid.out',status:'sent'},
    {id:'wamid.failed',status:'failed',errors:[{message:'private-error'}]},
  ]}));
  const results=await Promise.all([post(batch),post(body),post(batch)]);
  assert.deepEqual(results.map(r=>r.status),[200,200,200]);
  const saved=await rows();
  assert.deepEqual(saved.map(r=>r.action).sort(),['whatsapp.delivered','whatsapp.failed','whatsapp.inbound','whatsapp.read','whatsapp.sent']);
  assert.equal(saved.find(r=>r.action==='whatsapp.inbound').diff.type,'text');
  assert.doesNotMatch(JSON.stringify(saved),/private|wamid|سرّي|fixture|test-only/);
  const large = payload(change({...value, statuses:[], messages:Array.from({length:501},
    (_,i) => ({id:'test-'+i,type:'image'}))}));
  assert.equal((await post(large)).status,200);
  assert.equal((await post(large)).status,200);
  assert.equal((await rows()).length,506);
  assert.equal((await db.select().from(schema.outbox)).length,0);
  assert.equal(networkCalls,0);
  console.log('PASS retry, batched messages/statuses, duplicate suppression, privacy, no outbox or fetch');
} finally {
  await pg.close();
}
