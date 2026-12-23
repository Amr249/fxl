// node -r tsx/cjs scripts/test-shipping-documents.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const load = createRequire(import.meta.url);
const { shippingSchema } = load('@/modules/orders/schema');
const { OrderDocs } = load('@/modules/orders/order-docs');
const { docsAtSend, shipmentDocsFor, shippingCertificate } = load('@/modules/orders/required-docs');
const { DEST_COUNTRIES } = load('@/lib/countries');
const { docGroups } = load('@/modules/orders/docs');
const { PackingTemplate } = load('@/modules/orders/order-docs');
const { orderFields } = load('@/modules/leads/fields');
const { getDict } = load('@/lib/i18n');
load.cache[load.resolve('@/modules/orders/actions')] = {loaded:true,exports:{createShippingAction:async()=>null}};
const { ShippingForm } = load('@/modules/orders/shipping-form');
for (const locale of ['ar','en','zh']) {
  const t=getDict(locale);
  for (const staff of [undefined,{customerId:randomUUID(),action:async()=>null,cancelHref:'/staff/orders'}]) {
    const html=renderToStaticMarkup(createElement(ShippingForm,{t,locale,cities:[],addresses:[],ports:[],staff}));
    for (const key of ['pmTemplate','pmContact']) assert.ok(html.includes(t.shipping[key]),key);
    for (const key of ['pmFiles','pmManual']) assert.ok(!html.includes(t.shipping[key]),key);
  }
  const form=renderToStaticMarkup(createElement(PackingTemplate,{locale}));
  assert.ok(form.includes('/templates/fxl-packing-list-v2.xlsx') && form.includes('accept=".xlsx,.xls"'));
}
const fields=orderFields('shipping','ar',getDict('ar').countries,{hasAddresses:false});
assert.deepEqual(fields.find(f=>f.name==='packingMethod').options.map(o=>o.value),['template','contact']);
for(const k of ['supplierName','supplierPhone','supplierNotes']) assert.ok(fields.some(f=>f.name===k && f.when[0].in.includes('contact')));
const base = { intent:'submit', idempotencyKey:randomUUID(), prohibitedAck:'on', cnCityId:1, destCityId:2,
  delivery:'door', packingMethod:'template', docPacking:randomUUID(), docPurchase:randomUUID(), docInvoice:randomUUID() };
for (const country of DEST_COUNTRIES) {
  const expected = country==='SA'?'شهادة سابر (SABER)':country==='SD'?'شهادة ACD':'شهادة المنشأ';
  const cert=shippingCertificate(country);
  const fd = new FormData();
  const id = randomUUID();
  fd.set(cert.field,id);
  assert.equal(docGroups(fd).find(g=>g.ids.includes(id)).kind, country==='SA'?'certificate':country==='SD'?'acd':'origin');
  for (const locale of ['ar','en','zh']) {
    const html=renderToStaticMarkup(createElement(OrderDocs,{locale,country,shipping:true,required:true,skipPacking:true}));
    if (locale==='ar') {
      assert.equal((html.match(/aria-label="شهادة /g)??[]).length,1);
      assert.ok(html.includes(expected+' (اختياري)'));
      assert.ok(html.includes('بوليصة الشحن (اختياري)'));
      assert.ok(html.includes('الفاتورة التجارية *'));
    }
    assert.ok(html.length>100);
  }
  for (const mode of [{mode:'air'},{mode:'sea',seaMethod:'fcl',containers:[{type:'20GP',qty:1}]},{mode:'sea',seaMethod:'lcl',docPurchase:undefined,docInvoice:undefined}]) {
    const input={...base,...mode,destCountry:country};
    shippingSchema.parse(input);
    for (const old of ['manual','files']) assert.equal(shippingSchema.safeParse({...input,packingMethod:old}).success,false);
    const contact={...input,packingMethod:'contact',supplierName:'Supplier',supplierPhone:'+86 138 0013 8000',docPacking:undefined};
    shippingSchema.parse(contact);
    for (const key of ['supplierName','supplierPhone']) assert.equal(shippingSchema.safeParse({...contact,[key]:''}).success,false);
    assert.equal(shippingSchema.safeParse({...contact,supplierPhone:'wechat'}).success,false);
    assert.equal(shippingSchema.safeParse({...input,docPacking:undefined}).success,false);
    if (mode.seaMethod!=='lcl') assert.equal(shippingSchema.safeParse({...input,docPurchase:undefined}).success,false);
  }
}
assert.deepEqual(docsAtSend('manual'),['purchase_invoice','supplier_invoice']);
assert.deepEqual(docsAtSend('contact',true),[]);
assert.ok(shipmentDocsFor(false).includes('origin'));
console.log('PASS: all destinations, optional single certificate and bill, file mapping, air/FCL/LCL submission and later shipment requirements');
