// Run from fxl-portal with node -r tsx/cjs scripts/test-assignment.mjs.
// Real migrations, queries and server actions, using an in-memory Postgres only.
import { createRequire } from 'node:module';
const loadModule = createRequire(import.meta.url);
const assert = loadModule('node:assert/strict');
// Suppress the development outbox worker. No external messages during tests.
process.env.NODE_ENV = 'production';
const { randomUUID } = loadModule('node:crypto');
const { PGlite } = loadModule('@electric-sql/pglite');
const { drizzle } = loadModule('drizzle-orm/pglite');
const { migrate } = loadModule('drizzle-orm/pglite/migrator');
const { eq } = loadModule('drizzle-orm');
const stub = (path, exports) => { loadModule.cache[loadModule.resolve(path)] = { loaded: true, exports }; };
stub('server-only', {});
stub('next/cache', { revalidatePath() {} });
stub('next/navigation', { redirect() {} });
const schema = loadModule('@/db/schema');
const client = new PGlite();
const db = drizzle(client, { schema });
stub('@/db', { schema, getDb: async () => db });
const people = [
  ['77343dc0-27be-49cc-a91c-ab0f98818ac5','support'],
  ['d3fd9f92-4141-4ffa-83d0-f7c25c8bf63c','admin'],
  ['a0aba2ec-4e15-4cfb-956a-0ecf816826da','ops'],
  ['eefa916e-22c2-4dab-8fe6-d3406c31632d','ops'],
  ['b7e1da33-2abf-4ee0-a615-3c7a946a777a','finance'],
].map(([id,role],i) => ({ id, role, name: 'Employee '+i, username: 'renamed'+i, teamLead: false }));
const others = ['admin','support','finance','ops','pricing'].map(role => ({ id: randomUUID(), name:'Pixle '+role, username:'pixle.'+role, role }));
const admin = people[1];
let currentStaff = admin;
stub('@/modules/staff/session', { requireStaff: async () => currentStaff });
stub('@/lib/contact-check',{...loadModule('@/lib/contact-check'),emailDomainExists:async()=>true});
const { tasksRepo, taskToday } = loadModule('@/modules/tasks/repo');
const { taskSaveAction } = loadModule('@/modules/tasks/actions');
const { staffInbox, staffBell } = loadModule('@/modules/notify/staff-inbox');
const { crmRepo } = loadModule('@/modules/crm/repo');
const { handoffRepo } = loadModule('@/modules/handoff/repo');
const { acdRepo } = loadModule('@/modules/acd/repo');

async function test() {
  await migrate(db, { migrationsFolder: 'src/db/migrations' });
  await db.insert(schema.staffUsers).values([...people, ...others]);
  const ids = rows => rows.map(s => s.id).sort();
  for (const list of [await tasksRepo.assignable(admin),await crmRepo.owners(),await handoffRepo.opsStaff(),await acdRepo.opsStaff()]) {
    assert.deepEqual(ids(list), ids(people));
  }
  const form = new FormData();
  form.set('locale','ar');
  form.set('title','Assignment test');
  form.set('dueOn',taskToday());
  form.set('assignees',others[0].id);
  assert.ok((await taskSaveAction(null,form)).error);
  form.delete('assignees');
  form.set('allStaff','on');
  assert.equal(await taskSaveAction(null,form),undefined);
  const opts = { page:1,size:20,sort:'created' };
  for (const person of [...people,...others]) {
    const { rows } = await tasksRepo.list(person,{who:person.id},opts);
    const notes = await staffInbox.list(person.id,20,0);
    const n = people.includes(person) ? 1 : 0;
    assert.equal(rows.length,n);
    assert.equal((await tasksRepo.mineCounts(person,'mine')).today,n);
    assert.equal(notes.length,n);
    assert.equal(await staffBell(person.id),n);
    if(n) {
      assert.equal(notes[0].taskId,rows[0].id);
      assert.equal(notes[0].type,'task.assigned');
    }
  }
  const [task] = (await tasksRepo.list(people[0],{},opts)).rows;
  form.delete('allStaff');
  form.set('id',task.id);
  form.set('assigneeId',people[4].id);
  assert.equal(await taskSaveAction(null,form),undefined);
  assert.equal((await tasksRepo.list(people[0],{},opts)).total,0);
  assert.equal((await tasksRepo.list(people[4],{},opts)).total,2);
  assert.equal(await staffBell(people[4].id),2);
  const { handoffAction } = loadModule('@/modules/handoff/actions');
  const { syncAcdTask } = loadModule('@/modules/acd/service');
  const { syncFollowUpTask } = loadModule('@/modules/tasks/auto');
  const [customer] = await db.insert(schema.customers).values({
    fullName:'Example',email:'example@example.test',accountCode:'TEST',phone:'+10000000000',country:'SA',
    ownerId:people[4].id,followUpAt:new Date(),
  }).returning();
  const [order] = await db.insert(schema.orders).values({
    orderNo:'TEST',customerId:customer.id,type:'shipping',status:'under_review',
  }).returning();
  const handoff = new FormData();
  handoff.set('locale','ar');
  handoff.set('orderId',order.id);
  handoff.set('dept','shipping');
  handoff.set('staffId',others[3].id);
  assert.ok((await handoffAction(null,handoff)).error);
  for (const person of people) {
    handoff.set('staffId',person.id);
    assert.ok((await handoffAction(null,handoff)).ok);
    assert.equal((await handoffRepo.forOps(person.id,8,false))[0].id,order.id);
    const notes = await staffInbox.list(person.id,30,0);
    assert.equal(notes.filter(n=>n.type==='order.handoff' && n.payload.orderId===order.id).length,1);
  }
  assert.equal(await handoffRepo.countForOps(people[0].id,false),0);
  const [cert] = await db.insert(schema.acdCertificates).values({
    orderId:order.id,by:'fxl',assigneeId:people[2].id,
  }).returning();
  for (const person of [people[2],people[3]]) {
    await db.update(schema.acdCertificates).set({assigneeId:person.id}).where(eq(schema.acdCertificates.id,cert.id));
    await db.transaction(tx=>syncAcdTask(tx,cert.id,admin.id));
    const notes = await staffInbox.list(person.id,30,0);
    assert.equal(notes.filter(n=>n.kind==='acd' && n.type==='task.assigned').length,1);
  }
  await db.transaction(tx=>syncFollowUpTask(tx,customer.id,admin.id));
  assert.equal((await staffInbox.list(people[4].id,30,0)).filter(n=>n.kind==='follow_up').length,1);
  console.log('PASS: order hand-offs to all five, ACD transfer and customer follow-up');
  const beforeSave = await staffBell(people[4].id);
  assert.equal(await taskSaveAction(null,form),undefined);
  assert.equal(await staffBell(people[4].id),beforeSave);
  await db.update(schema.staffUsers).set({status:'disabled'}).where(eq(schema.staffUsers.id,people[0].id));
  assert.equal((await crmRepo.owners()).length,4);
  console.log('PASS: five recipients, excluded accounts, lists, counters, bells, reassignment and disabled staff');
  const { confirmVolume } = loadModule('@/modules/warehouse/cbm-review');
  const { checkWhere } = loadModule('@/modules/warehouse/repo');
  const { describe, waTemplate } = loadModule('@/modules/notify/templates');
  const wr = schema.warehouseReceipts;
  await db.insert(schema.packingLists).values({orderId:order.id,totalCbm:'10'});
  const [first,second] = await db.insert(wr).values(['4',null].map((cbm,i)=>({
    receiptNo:'WR-'+i,customerId:customer.id,forOrderId:order.id,cbm,createdBy:admin.id,
  }))).returning();
  const review = (received,receiptId=first.id) => confirmVolume(admin.id,{receiptId,orderId:order.id,expected:10,received});
  const volume = value => db.update(wr).set({cbm:value}).where(eq(wr.id,second.id));
  const filtered = cbm => db.select({id:wr.id}).from(wr).where(checkWhere({cbm})[0]);
  const alerts = () => db.select().from(schema.notifications).where(eq(schema.notifications.type,'warehouse.cbm_difference'));
  assert.equal(await review(4),null);
  assert.equal((await filtered('partial')).length,0);
  await volume('6');
  assert.equal((await filtered('full')).length,2);
  assert.equal((await review(10)).result,'full');
  assert.equal((await alerts()).length,0);
  await volume('5.999');
  assert.equal(await review(10),null);
  assert.equal((await filtered('partial')).length,2);
  await Promise.all([review(9.999),review(9.999,second.id)]);
  const [short] = await alerts();
  assert.equal((await alerts()).length,1);
  assert.equal(short.customerId,customer.id);
  assert.equal(short.payload.difference,0.001);
  assert.match(describe(short.type,short.payload,'ar').text,/النقص/);
  await volume('7.25');
  assert.equal((await filtered('excess')).length,2);
  assert.equal((await review(11.25)).result,'excess');
  const excess = (await alerts()).find(n=>n.payload.result==='excess');
  for (const lang of ['ar','en','zh']) {
    const text = describe(excess.type,excess.payload,lang).text;
    for (const value of ['TEST','10','11.25','1.25']) assert.ok(text.includes(value),text);
    assert.ok(waTemplate(excess.type,excess.payload,lang,'Example').params.join(' ').includes('11.25'));
  }
  const queue = await db.select().from(schema.outbox).where(eq(schema.outbox.event,short.type));
  assert.equal(queue.length,2);
  const {setReceiptCheck}=loadModule('@/modules/warehouse/ops-service');
  process.env.WHATSAPP_TOKEN='stub';
  process.env.WHATSAPP_PHONE_NUMBER_ID='stub';
  await db.update(schema.customers).set({otpChannel:'whatsapp',notifyWhatsapp:true}).where(eq(schema.customers.id,customer.id));
  const check={id:first.id,goodsMatch:'mismatch',matchNote:'PRIVATE',customerReason:'Test reason'};
  const mismatchQueue=()=>db.select().from(schema.outbox).where(eq(schema.outbox.event,'warehouse.mismatch'));
  await setReceiptCheck(admin.id,check);
  await setReceiptCheck(admin.id,check);
  const notices=await mismatchQueue();
  assert.deepEqual(notices.map(n=>n.channel).sort(),['email','whatsapp']);
  assert.equal(notices[0].payload.customerReason,check.customerReason);
  assert.ok(!JSON.stringify(notices).includes('PRIVATE'));
  assert.equal(Number(notices[0].payload.receivedCbm),11.25);
  const {recordReceipt}=loadModule('@/modules/warehouse/service');
  const {receiptSchema}=loadModule('@/modules/warehouse/schema');
  for(const goodsMatch of ['match','mismatch']) {
    const created=await recordReceipt(admin.id,receiptSchema.parse({...check,customerId:customer.id,cartons:3,goodsMatch,cbm:2}),[]);
    const event=goodsMatch==='match'?'warehouse.received':'warehouse.mismatch';
    const rows=await db.select().from(schema.outbox).where(eq(schema.outbox.event,event));
    const row=rows.find(n=>n.channel==='email' && n.payload.receiptId===created.value.id);
    assert.ok(row,JSON.stringify(created));
    assert.equal(row.payload.cartons,3);
    assert.equal(row.payload.customerReason,goodsMatch==='match'?undefined:check.customerReason);
  }
  await db.update(schema.customers).set({notifyEmail:false}).where(eq(schema.customers.id,customer.id));
  await setReceiptCheck(admin.id,{...check,customerReason:'Updated'});
  assert.equal((await mismatchQueue()).filter(n=>n.channel==='email').length,2);
  const {editCustomerAction}=loadModule('@/modules/leads/actions');
  const save=async (c,fields={})=>{
    const fd=new FormData();
    const original=encodeURIComponent(JSON.stringify([c.fullName,c.companyName,c.country,c.phone,c.email]));
    for (const [k,v] of Object.entries({id:c.id,locale:'ar',fullName:'Updated name',companyName:'Company',phone:c.phone,email:c.email||'',country:c.country,original,...fields})) fd.set(k,v);
    return editCustomerAction(null,fd);
  };
  const [lead]=await db.insert(schema.customers).values({accountCode:'NEW',source:'whatsapp',country:'SA',phone:'+966547014904',fullName:'New lead',ownerId:people[0].id,phoneVerifiedAt:new Date()}).returning();
  const read=async id=>(await db.select().from(schema.customers).where(eq(schema.customers.id,id)))[0];
  currentStaff=people[0];
  assert.ok((await save(customer)).error);
  assert.ok((await save(lead,{email:customer.email})).error);
  assert.ok((await save(lead,{email:'Lead@Example.test'})).ok);
  const changed=await read(lead.id);
  assert.equal(changed.email,'lead@example.test');
  assert.ok(changed.phoneVerifiedAt);
  assert.equal(changed.companyName,'Company');
  assert.ok((await save(lead)).error);
  currentStaff=admin;
  assert.ok((await save(customer,{phone:lead.phone})).error);
  assert.ok((await save(customer,{phone:'+966547014905'})).ok);
  assert.equal((await read(customer.id)).ownerId,customer.ownerId);
  assert.ok((await save(changed,{phone:'+966547014906'})).ok);
  assert.equal((await read(lead.id)).phoneVerifiedAt,null);
  console.log('PASS: customer editing, both sources, permissions, duplicates, stale edits and verification');
  console.log('PASS: CBM filters, missing measurements, stale forms, multiple deliveries, deduplication, multilingual notices and outbox');
}
test().catch(e=>{ console.error(e.message.slice(0,500),e.cause?.message,e.stack?.split('\n').slice(-4));process.exitCode=1; }).finally(()=>client.close());
