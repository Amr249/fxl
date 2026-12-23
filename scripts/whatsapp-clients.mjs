// node -r tsx/cjs scripts/whatsapp-clients.mjs [check|submit|preview]
// No argument runs an offline contract check. No mode sends a customer message.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const load = createRequire(import.meta.url);
const { WA_TEMPLATE_KEYS, waTemplate } = load('../src/modules/notify/templates.ts');
const sender = '8613416435332';
const definitions = [
  ['order.submitted','استلمنا طلبك رقم {{2}} وسنبلغك عند تحديثه.','We received your order {{2}}. We will notify you of any updates.','FXL-SH-1024'],
  ['order.needs_action','طلبك رقم {{2}} يحتاج إجراء منك. المطلوب هو {{3}}.','Order {{2}} needs your attention. Please review this request from our team: {{3}}.','FXL-SH-1024',['إرفاق الفاتورة','Attach the invoice']],
  ['order.status','تحديث لطلبك رقم {{2}}. الحالة الحالية هي {{3}}.','Order {{2}} has been updated. Current status: {{3}}.','FXL-SH-1024',['قيد المعالجة','Processing']],
  ['quote.sent','عرض سعر الطلب {{2}} جاهز بقيمة {{3}}. راجع التفاصيل في البوابة.','Your quote for order {{2}} is ready. Total: {{3}}. Review it in the portal.','FXL-SH-1024','USD 500'],
  ['invoice.issued','صدرت الفاتورة رقم {{2}} بمبلغ {{3}}. يمكنك مراجعتها في البوابة.','Invoice {{2}} has been issued for {{3}}. You can review it in the portal.','INV-1024','USD 500'],
  ['payment.received','أكدنا استلام دفعتك بمبلغ {{2}} للفاتورة رقم {{3}}.','We confirmed your payment of {{2}} for invoice {{3}}.','USD 500','INV-1024'],
  ['payment.rejected','تعذر تأكيد دفعة الفاتورة رقم {{2}}. السبب هو {{3}}.','We could not confirm the payment for invoice {{2}}. Reason: {{3}}.','INV-1024',['الإيصال غير واضح','Unreadable receipt']],
  ['shipment.stage','تحديث شحنتك رقم {{2}}. الحالة الحالية هي {{3}}.','Shipment {{2}} has been updated. Current status: {{3}}.','FXL-TR-1024',['تم الشحن','Shipped']],
  ['ticket.reply','لديك رد جديد على تذكرة الدعم رقم {{2}}. افتح التذكرة لقراءة الرد.','There is a new reply to support ticket {{2}}. Open the ticket to read it.','T-1024'],
  ['warehouse.received','لديك تحديث من فليكس بخصوص حسابك أو طلبك. {{2}}. راجع التفاصيل في البوابة.','FXL has an update about your account or order. {{2}}. View details in the portal.', ['وصلت البضاعة إلى المستودع','Your goods arrived at the warehouse']],
];
const templates = definitions.flatMap(([event,ar,en,...samples]) => ['ar','en'].map((language,i)=>{
  const tpl = waTemplate(event,{},language,'Demo');
  const text = i ? 'Hello {{1}}, '+en : 'مرحبًا {{1}}، '+ar;
  const example = [i?'Ahmed':'أحمد',...samples.map(s=>Array.isArray(s)?s[i]:s)];
  assert.equal(tpl.params.length,example.length,event);
  assert.deepEqual([...text.matchAll(/\{\{(\d+)\}\}/g)].map(m=>+m[1]),example.map((_,j)=>j+1));
  const portal='https://client.flexlogistics.pro/';
  return {name:tpl.name,language,category:'UTILITY',components:[
    {type:'BODY',text,example:{body_text:[example]}},
    {type:'BUTTONS',buttons:[{type:'URL',text:i?'Open portal':'فتح البوابة',url:portal+'{{1}}',example:[portal+language+'/dashboard']}]},
  ]};
}));
assert.equal(new Set(templates.map(t=>t.name+':'+t.language)).size,2*(WA_TEMPLATE_KEYS.length-1));

async function main(mode) {
  if(!mode) return console.log('Offline checks passed for',templates.length,'customer templates. No network requests.');
  if(mode==='preview') return console.log(JSON.stringify(templates,null,2));
  if(!['check','submit'].includes(mode))throw Error('Expected check, submit or preview');
  const {WHATSAPP_TOKEN:token,WHATSAPP_BUSINESS_ACCOUNT_ID:waba}=process.env;
  if(!token||!/^\d+$/.test(waba??''))throw Error('Provide WHATSAPP_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID through the environment.');
  async function graph(path,body) {
    const r=await fetch('https://graph.facebook.com/v25.0/'+waba+'/'+path,{
      method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined,
    });
    const result=await r.json();
    if(!r.ok)throw Error('Meta HTTP '+r.status+' error '+result.error?.code+' subcode '+result.error?.error_subcode);
    return result;
  }
  async function list(path){
    const rows=[];
    let after='';
    do{
      const r=await graph(path+'&limit=100'+(after?'&after='+encodeURIComponent(after):''));
      rows.push(...r.data);
      after=r.paging?.next?r.paging.cursors.after:'';
    }while(after);
    return rows;
  }
  const phones=await list('phone_numbers?fields=id,display_phone_number,code_verification_status,status');
  const phone=phones.find(p=>p.display_phone_number.replace(/\D/g,'')===sender);
  if(!phone||phone.code_verification_status!=='VERIFIED'||phone.status!=='CONNECTED')throw Error('The requested FXL sender is not verified and connected.');
  if(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_PHONE_NUMBER_ID!==phone.id)throw Error('Configured sender ID does not match the new SIM.');
  console.log('Verified FXL Phone Number ID',phone.id);
  const existing=await list('message_templates?fields=name,language,status,components');
  for(const t of templates){
    const remote=existing.find(r=>r.name===t.name&&r.language===t.language);
    const status=remote?.status??(mode==='submit'?(await graph('message_templates',t)).status:'MISSING');
    console.log(t.name,t.language,status);
    if(status!=='APPROVED')process.exitCode=2;
  }
}
main(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1;});
