import 'server-only';
import { and, desc, eq, gt, isNull, like, or } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { hashOtp, sha256 } from '@/lib/crypto';
import { isCountry } from '@/lib/world';
import type { AssistantTool } from '@/modules/assistant/tools';
import { canOpenCustomer } from '@/modules/crm/access';
import { STAGES } from '@/modules/crm/i18n';
import { SHIPMENT_STAGES } from '@/modules/shipments/stages';
import { pickScope } from '@/modules/staff-entry/access';
import { entryRepo } from '@/modules/staff-entry/repo';
import { assignmentStaff } from '@/modules/staff/assignment';
import type { Staff } from '@/modules/staff/session';
import { lclOrder, missingDocs } from '@/modules/orders/docs-repo';
import { needsShipmentDocs, shipmentDocsFor } from '@/modules/orders/required-docs';
import { tasksRepo } from '@/modules/tasks/repo';
import { catalog } from '@/modules/assistant/analyst';
import { consoleGuide } from '@/modules/assistant/console-guide';
import { actionActor } from './actor';
import { issuer } from './config';
import { welcome } from './welcome';
import { registry } from './registry';

type Op = typeof registry[number];
type Grant = { staff:Staff; sessionId:string; write:boolean };
const documents = ['docPurchase','docOrigin','docInvoice','docPacking','docBl','docCert','docAcd'];
const stages = SHIPMENT_STAGES.join('|');
const hints:Record<string,string> = {
  'staff.addStaff':'Requires email. A random undisclosed password is generated. Employee must set their own password via Forgot password in FXL.',
  'files.upload':'Upload supplied file bytes (canonical base64, no prefix). Use internal=1 for private files. orderId links to an order and can trigger automatic shipment creation. Returns a file ID.',
  'tasks.attach':'Upload actual user-supplied file to an existing task. Canonical base64 without prefix.',
  'store.image':'Upload user-supplied image. Becomes PUBLIC immediately. Base64 without prefix.',
  'staff-entry.addCustomer':'New customer. ISO alpha-2 country, international phone. flow defaults to order. Creates the account only.',
  'leads.createLead':'New sales lead with optional ownerId and note.',
  'leads.editCustomer':'Partial update. Supply id and only changes. Changing login contacts signs the customer out.',
  'billing.newInvoice':'Use an existing orderNo. currency USD|CNY|SAR|SDG, kind shipping|purchase|other. dueDays 0-120 (default 7). lines is JSON array of {labelAr,labelEn,qty,unitPrice}. Do not send without a separate request.',
  'billing.updateDraft':'Unapproved invoice only. lines JSON array of {labelAr,labelEn,qty,unitPrice}.',
  'quotes.sendQuote':'lines JSON array of {labelAr,labelEn,qty,unitPrice}. Specify validUntil as YYYY-MM-DD.',
  'shipments.createShipment':'Use order UUID. mode sea|air|land, stage '+stages+'. eta YYYY-MM-DD. Can notify the customer.',
  'staff-entry.staffShipment':'Existing orderChoice=existing with orderId, or quick with quickType and quickDescription. mode sea|air|land, stage '+stages,
  'shipments.addEvent':'occurredAt in Riyadh time YYYY-MM-DDTHH:mm. stage '+stages+'. Can notify customer.',
  'tasks.taskSave':'Create without id. dueOn YYYY-MM-DD, priority low|normal|high|urgent. Repeat assignees for multiple staff. Editing requires id and assigneeId.',
  'warehouse.receiptCheck':'goodsMatch match|mismatch. Include matchNote and customerReason for a discrepancy. permits needed|none.',
  'warehouse.recordReceipt':'goodsMatch match|mismatch, condition ok|short|damaged. Can notify customer.',
  'staff-entry.staffShipping':'containers is a JSON array. Ask before confirming prohibitedAck=on.',
  'staff-entry.staffPurchase':'items is a JSON array. Ask before confirming prohibitedAck=on.',
  'pricing.importTrips':'rows is a JSON array of trip records.',
};
const required:Record<string,string> = {
  'warehouse.receiptOrder':'id','warehouse.volume':'orderId receiptId expected received','documents.attachOrderDocuments':'orderId kind files',
  'staff.addStaff':'name username email role','files.upload':'name mime base64 kind','tasks.attach':'name mime base64 taskId','store.image':'name mime base64',
  'staff-entry.addCustomer':'fullName phone country','leads.createLead':'fullName phone country',
  'leads.editCustomer':'id','billing.newInvoice':'orderNo currency kind lines','billing.updateDraft':'invoiceId currency kind lines',
  'billing.recordPayment':'invoiceId amount paidAt method','billing.voidInvoice':'invoiceId reason',
  'shipments.createShipment':'orderId mode stage','staff-entry.staffShipment':'customerId orderChoice mode stage',
  'shipments.addEvent':'shipmentId stage occurredAt','tasks.taskSave':'title dueOn','tasks.taskStatus':'id to',
  'tasks.commentAdd':'taskId body','warehouse.receiptCheck':'id goodsMatch','warehouse.recordReceipt':'customerId',
  'quotes.sendQuote':'orderId currency validUntil lines','support.staffReply':'ticketId body',
  'staff-entry.staffNewTicket':'customerId subject body','pricing.importTrips':'mode rows',
};
function fieldsOf(op:Op) {
  if (op.fields.includes('ar_KEY')) return (op.name.startsWith('crm.') ? STAGES : SHIPMENT_STAGES).flatMap(key=>['ar_'+key,'en_'+key]);
  return /^(staff-entry.staff(Shipping|Customs|Shipment)|leads.createStaffOrder)$/.test(op.name)
    ? Array.from(new Set([...op.fields,...documents])) : op.fields;
}
function needs(op:Op) {
  if (op.fields.includes('ar_KEY')) return fieldsOf(op);
  if (required[op.name]) return required[op.name].split(' ');
  if (/^staff-entry\.staff(Shipping|Transport|Customs|Purchase|ProductRequest)/.test(op.name)) return ['customerId'];
  return op.fields.filter(f=>['id','invoiceId','taskId','ticketId','orderId','customerId','ids','quoteId','paymentId','claimId','entryId'].includes(f)
    && !/(Save|saveAccount|saveEntry|saveCategory|saveStatus|bulkAssign|customerAssign|orderBulkMove|approvalBulk|taskBulk|attachOrderDocuments|files.upload|purchaseOverride|finance.addCost)$/.test(op.name)
    && (f!=='id' || !op.fields.includes('ids')));
}
const pair = z.strictObject({key:z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,70}$/), value:z.string().max(14000000)});
const input = z.strictObject({action:z.string(), fields:z.array(pair).max(500)});
const fieldSchema = {type:'array',description:'One key/value per form field. Use strings, repeat keys for multi-select, encode nested lists like lines as JSON strings. Use on for checked boxes.',items:{type:'object',properties:{key:{type:'string'},value:{type:'string'}},required:['key','value'],additionalProperties:false}};
const linesSchema = z.array(z.strictObject({labelAr:z.string().trim().min(1).max(200),labelEn:z.string().trim().min(1).max(200),qty:z.number().positive().max(1000000),unitPrice:z.number().nonnegative().max(100000000)})).min(1).max(50);

async function prepare(me:Staff, op:Op, pairs:z.infer<typeof pair>[]) {
  const fields = fieldsOf(op);
  const fd = new FormData();
  const unknown = pairs.filter(p=>!fields.includes(p.key)).map(p=>p.key);
  if (unknown.length) return {error:'unknown_fields',unknown,fields};
  for (const {key,value} of pairs) {
    if (key!=='base64' && value.length>60000) return {error:'field_too_large',key};
    if (fd.has(key) && !/^(ids|assignees|members|labels|photos|checks|receipts|files|images|receiptIds|line[A-Z]\w*|doc[A-Z]\w*)$/.test(key)) return {error:'duplicate_field',key};
    fd.append(key,value);
  }
  const missing = needs(op).filter(f=>!String(fd.get(f)??'').trim());
  if (missing.length) return {error:'ask_for_missing_fields',missing,help:hints[op.name]};
  fd.set('locale','ar');
  const get = (key:string)=>String(fd.get(key)??'');
  let summary:unknown;
  if(op.name==='labels.saveLabels')fd.set('side','staff');
  if(op.name==='staff.addStaff'&&!z.email().safeParse(get('email')).success)return {error:'email_required'};
  if(op.name==='staff-entry.staffShipment'&&get('orderChoice')==='quick'&&(!get('quickDescription')||!get('quickType')))return {error:'provide_quickDescription_and_quickType'};
  if (op.name==='staff-entry.addCustomer' && !fd.has('flow')) fd.set('flow','order');
  if (op.name==='leads.editCustomer') {
    if (!z.uuid().safeParse(get('id')).success || pairs.length<2) return {error:'provide_customer_id_and_changes'};
    const db=await getDb();
    const [c]=await db.select().from(s.customers).where(eq(s.customers.id,get('id')));
    if (!c || !canOpenCustomer(me,c.ownerId)) return {error:'not_found'};
    for (const key of ['fullName','companyName','country','phone','email'] as const) if (!fd.has(key)) fd.set(key,c[key]??'');
    fd.set('original',encodeURIComponent(JSON.stringify([c.fullName,c.companyName,c.country,c.phone,c.email])));
    summary={accountCode:c.accountCode,name:c.fullName};
  }
  if (['staff-entry.addCustomer','leads.createLead','leads.editCustomer'].includes(op.name)) {
    if (!isCountry(get('country').toUpperCase()) || get('fullName').trim().length<3 || get('phone').length<6) return {error:'check_country_name_phone'};
  }
  if (['billing.newInvoice','billing.updateDraft'].includes(op.name)) {
    let lines;
    try { lines=linesSchema.parse(JSON.parse(get('lines'))); } catch { return {error:'invalid_lines',help:hints[op.name]}; }
    if (!['USD','CNY','SDG','SAR'].includes(get('currency')) || !['shipping','purchase','other'].includes(get('kind'))) return {error:'check_currency_and_kind'};
    if (op.name==='billing.newInvoice' && !fd.has('dueDays')) fd.set('dueDays','7');
    summary={total:Number(lines.reduce((n,l)=>n+Math.round(l.qty*l.unitPrice*100)/100,0).toFixed(2)), currency:get('currency')};
  }
  if (op.name==='billing.newInvoice'||op.name==='shipments.createShipment'||(op.name==='staff-entry.staffShipment'&&get('orderChoice')==='existing')) {
    const {customers:c,orders:o}=s;
    if(op.name!=='billing.newInvoice' && !z.uuid().safeParse(get('orderId')).success) return {error:'invalid_order_id'};
    const db=await getDb();
    const [target]=await db.select({customer:c.fullName,account:c.accountCode,orderNo:o.orderNo,status:o.status,type:o.type,customerId:c.id}).from(o)
      .innerJoin(c,eq(c.id,o.customerId)).where(and(op.name==='billing.newInvoice'?eq(o.orderNo,get('orderNo')):eq(o.id,get('orderId')),me.role==='support'?eq(c.ownerId,me.id):undefined));
    if(!target) return {error:'order_not_found'};
    if (op.name!=='billing.newInvoice') {
      if (get('customerId') && get('customerId')!==target.customerId) return {error:'order_customer_mismatch'};
      if (!['accepted','processing'].includes(target.status))return {error:'order_not_ready',status:target.status};
      if (needsShipmentDocs(target.type)){
        const missing=await missingDocs(get('orderId'),shipmentDocsFor(await lclOrder(get('orderId'))));
        if(missing.length)return {error:'missing_documents',missing};
      }
    }
    summary={target,amount:summary};
  }
  return {fd,summary};
}

// Serialize consumption on the connection row. No business payload or credential is written to the audit log.
async function claim(grant:Grant, key:string, action:string) {
  const db=await getDb();
  const {staffSessions:t, auditLog:a, staffUsers:u}=s;
  return db.transaction(async tx=>{
    const [live]=await tx.select({id:t.id}).from(t).innerJoin(u,eq(u.id,t.staffId)).where(and(eq(t.id,grant.sessionId),
      eq(t.staffId,grant.staff.id),eq(u.role,grant.staff.role),eq(u.status,'active'),isNull(t.revokedAt),gt(t.expiresAt,new Date()),like(t.tokenHash,'mcp:w:%'))).for('update');
    if(!live) return false;
    const [used]=await tx.select({id:a.id}).from(a).where(and(eq(a.entity,'mcp'),eq(a.entityId,key))).limit(1);
    if(used) return false;
    await tx.insert(a).values({actorType:'staff',actorId:grant.staff.id,action:'mcp.attempt',entity:'mcp',entityId:key,diff:{action}});
    return true;
  });
}

function schema(properties:Record<string,unknown>,required:string[]=[]) {
  return {type:'object',properties,required,additionalProperties:false};
}
const str={type:'string'};
const args={action:str,fields:fieldSchema};
export function operationTools(grant:Grant,reads:AssistantTool[]):AssistantTool[] {
  const me=grant.staff;
  const ops=registry.filter(o=>me.role==='admin'||o.roles.includes(me.role)||(o.roles.includes('all')&&['finance','ops','support'].includes(me.role)));
  const tool=(name:string,description:string,parameters:Record<string,unknown>,run:(a:Record<string,unknown>)=>Promise<unknown>):AssistantTool=>
    ({name,description,parameters,run:(_,a)=>run(a)});
  async function action(raw:Record<string,unknown>, execute:boolean) {
    const {ticket,...rest}=raw;
    const parsed=input.safeParse(rest);
    if(!parsed.success) return {error:'use_action_and_fields_array',details:parsed.error.issues.slice(0,4)};
    const op=ops.find(o=>o.name===parsed.data.action);
    if(!op||!grant.write) return {error:'not_allowed'};
    const draft=await prepare(me,op,parsed.data.fields);
    if(!draft.fd) return draft;
    const {fd,summary}=draft;
    const stamp=execute?Number(String(ticket).split('.')[0]):Date.now();
    const digest=hashOtp('mcp-action',JSON.stringify([grant.sessionId,me.id,me.role,op.name,stamp,[...fd],summary]));
    const expected=stamp+'.'+digest;
    if(!execute) return {status:'preview_only',action:op.name,fields:parsed.data.fields.map(f=>f.key==='base64'?{key:f.key,sha256:sha256(f.value)}:f),summary,ticket:expected,expiresInSeconds:600,
      next:'Show the exact changes and effects. Ask the employee to confirm. Only then call fxl_execute with the identical fields and ticket.'};
    if(ticket!==expected||!Number.isSafeInteger(stamp)||stamp>Date.now()||Date.now()-stamp>600000) return {error:'expired_or_changed_prepare_again'};
    if(!await claim(grant,sha256(expected),op.name)) return {error:'already_attempted_or_revoked_check_result'};
    try {
      const result=await actionActor.run(me,()=>op.run(fd));
      return result??{completed:true};
    } catch(e) {
      const digest=(e as {digest?:string}).digest;
      if(digest?.startsWith('NEXT_REDIRECT;')){
        const url=decodeURIComponent(digest.split(';')[2]);
        if(url.startsWith('/ar/staff/')) return {completed:true,url:issuer+url};
      }
      return {error:'result_unknown_check_dashboard_before_retry'};
    }
  }
  const result:AssistantTool[]=[
    tool('fxl_connection','Identify the signed-in employee and explain their actual access and job-specific examples. Call first after connecting. No business records are read.',schema({}),async ()=>welcome(me,grant.write,[...reads,...result].map(t=>t.name),ops.map(o=>o.name))),
    tool('fxl_actions','List available dashboard operations by area, or pass an exact action to get its form fields. Ask for missing information, never invent IDs. Use uploaded FXL file IDs only.',schema({action:str,area:str}),async a=>{
      const found=ops.filter(o=>(!a.area||o.name.split('.')[0]===a.area)&&(!a.action||o.name===a.action));
      return {canExecute:grant.write,actions:found.map(o=>a.action||a.area?{name:o.name,fields:fieldsOf(o),required:needs(o),help:hints[o.name]}:o.name)};
    }),
  ];
  if(me.role==='pricing'||me.role==='admin')result.push(tool('fxl_trips','Find trips by carrier or port on the pricing board, including hidden and expired records.',schema({query:str,page:{type:'integer',minimum:1}}),async a=>{
    const {pricingRepo}=await import('@/modules/pricing/repo');
    return pricingRepo.list({status:'all',q:String(a.query??'').slice(0,80)},undefined,{page:Math.max(1,Math.trunc(Number(a.page)||1)),size:30});
  }));
  if(me.role!=='pricing') result.push(
    tool('fxl_datasets','Get names and fields of datasets for analyse_data. Optional dataset name.',schema({dataset:str}),async a=>
      catalog(me.role).split('\n').filter(line=>!a.dataset||line.startsWith(String(a.dataset)+' ='))),
    tool('fxl_export','Build a signed-in download link. Accounting report ledger|trial|income|balance. Finance kind daily|weekly|monthly|yearly. Tasks r is the report filter. Container needs id.',schema({area:str,id:str,report:str,kind:str,day:str,from:str,to:str,r:str,account:str,customer:str},['area']),async a=>{
      const base=issuer+'/api/staff/';
      const q=new URLSearchParams({locale:'ar'});
      for(const key of ['report','kind','day','from','to','r','account','customer'])if(typeof a[key]==='string')q.set(key,String(a[key]));
      const manager=me.role==='admin';
      if(a.area==='tasks'&&manager)return {url:base+'tasks/report?'+q};
      if(a.area==='container'&&['admin','finance','ops'].includes(me.role)&&z.uuid().safeParse(a.id).success)return {url:base+'containers/'+a.id+'/export?'+q};
      if(manager||me.role==='finance'){
        if(a.area==='accounting'&&['ledger','trial','income','balance'].includes(String(a.report)))return {url:base+'accounting/export?'+q};
        if(a.area==='finance')return {url:base+'reports/export?'+q};
      }
      return {error:'not_available_or_invalid_parameters'};
    }),tool('fxl_guide','Find dashboard pages, export links and controls by Arabic or English topic. Passwords, verification codes and browser session settings stay in the signed-in portal.',schema({question:str},['question']),async a=>consoleGuide(me.role,'ar',null,String(a.question).slice(0,300))),tool('fxl_lookup','Look up staff for assignment, customers by name or phone, orders and invoices by exact account code or number. Never guess between matches.',schema({kind:{type:'string',enum:['staff','customers','orders','invoices','projects','labels','cities','ports','accounts','categories','products','team']},query:str},['kind']),async a=>{
    if(a.kind==='staff') return assignmentStaff();
    if(a.kind==='projects')return tasksRepo.projectOptions(me);
    if(a.kind==='labels')return tasksRepo.labels();
    const ref=await getDb();
    if(a.kind==='cities'||a.kind==='ports'){
      const table=a.kind==='cities'?s.cities:s.ports;
      const q=String(a.query??'').trim().slice(0,50);
      return ref.select().from(table).where(q?or(eq(table.country,q.toUpperCase()),like(table.nameAr,'%'+q+'%'),like(table.nameEn,'%'+q+'%')):undefined).limit(80);
    }
    if(me.role==='finance'||me.role==='admin'){
      if(a.kind==='accounts')return ref.select({id:s.accounts.id,code:s.accounts.code,name:s.accounts.nameAr}).from(s.accounts).limit(150);
      if(a.kind==='categories')return ref.select().from(s.finCategories).limit(150);
    }
    if(me.role==='admin'){
      if(a.kind==='products')return ref.select({id:s.storeProducts.id,name:s.storeProducts.name,slug:s.storeProducts.slug}).from(s.storeProducts).limit(100);
      if(a.kind==='team')return ref.select({id:s.staffUsers.id,name:s.staffUsers.name,role:s.staffUsers.role,status:s.staffUsers.status}).from(s.staffUsers).limit(100);
    }
    const q=String(a.query??'').trim().slice(0,100);
    if(q.length<2) return {error:'provide_search_text'};
    if(a.kind==='customers')return entryRepo.search({q,scope:pickScope(me),page:1,size:15});
    const db=await getDb();
    const {customers:c,orders:o,invoices:i}=s;
    const scope=me.role==='support'?eq(c.ownerId,me.id):undefined;
    if(a.kind==='orders')return db.select({id:o.id,orderNo:o.orderNo,status:o.status,account:c.accountCode,customer:c.fullName}).from(o).innerJoin(c,eq(c.id,o.customerId))
      .where(and(scope,or(eq(c.accountCode,q),eq(o.orderNo,q)))).orderBy(desc(o.createdAt)).limit(20);
    if(a.kind==='invoices')return db.select({id:i.id,invoiceNo:i.invoiceNo,status:i.status,account:c.accountCode,customer:c.fullName}).from(i).innerJoin(c,eq(c.id,i.customerId))
      .where(and(scope,or(eq(c.accountCode,q),eq(i.invoiceNo,q)))).orderBy(desc(i.createdAt)).limit(20);
    return {error:'unknown_kind'};
  }));
  if(grant.write)result.push(
    tool('fxl_prepare','Preview any action from fxl_actions without committing. Ask for missing fields. Show the preview and wait for explicit confirmation.',schema(args,['action','fields']),a=>action(a,false)),
    tool('fxl_execute','Execute one confirmed preview as the authenticated employee. Only after explicit confirmation of the exact effect. Can delete, charge, send or change records. Never retry automatically.',schema({...args,ticket:str},['action','fields','ticket']),a=>action(a,true))
  );
  return result;
}
