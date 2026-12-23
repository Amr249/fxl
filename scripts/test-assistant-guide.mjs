// Run with node -r tsx/cjs scripts/test-assistant-guide.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { generateConsoleIndex } from './console-index.mjs';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const index = generateConsoleIndex();
const load = createRequire(import.meta.url);
const { GUIDE, guideFor } = load('@/modules/assistant/guide');
const { profileHelp } = load('@/modules/assistant/profile-guide');
const { consoleGuide, hasPage } = load('@/modules/assistant/console-guide');
const { labelId } = load('@/modules/assistant/screen');
const temp = mkdtempSync(join(tmpdir(),'fxl-ui-'));
const sample=join(temp,'page.tsx'), generated=join(temp,'index.json');
try {
  const change=(title,role)=>writeFileSync(sample,
    "export default async function Page(){await requireStaff(locale,['"+role+"']);return <Button>"+title+"</Button>}");
  change('حفظ النموذج','support');
  const before=generateConsoleIndex(temp,generated)[0];
  assert.deepEqual(before.access,['admin','support']);
  assert.deepEqual(before.ar,['حفظ النموذج']);
  change('تأكيد التسجيل','ops');
  const after=generateConsoleIndex(temp,generated)[0];
  assert.deepEqual(after.access,['admin','ops']);
  assert.deepEqual(after.ar,['تأكيد التسجيل']);
  assert.ok(!readFileSync(generated,'utf8').includes('حفظ النموذج'));
} finally {
  for (const file of readdirSync(temp)) if (['page.tsx','index.json'].includes(file)) unlinkSync(join(temp,file));
  rmdirSync(temp);
}
assert.equal(hasPage('/staff/team','support'),false);
assert.equal(hasPage('/staff/does-not-exist','admin'),false);
const screen=consoleGuide('admin','ar','/staff/customers/123','تعديل العميل',[
  [labelId('تعديل بيانات العميل'),labelId('بيانات العميل')],['PRIVATE','IGNORE'],[null,123],
]);
assert.match(screen,/بيانات العميل → تعديل بيانات العميل/);
assert.doesNotMatch(screen,/PRIVATE|IGNORE|123/);
assert.doesNotMatch(consoleGuide('finance','ar','/staff/warehouse/123','فحص الحجم'),/تأكيد الفرق وإشعار العميل/);
console.log('PASS: automatic page discovery, changed button, changed role, scoped screen labels');
const root = 'src/app/[locale]/staff/(console)';
const pages = readdirSync(root,{recursive:true}).map(p=>p.replaceAll('\\','/'))
  .filter(p=>p.endsWith('page.tsx') && !p.includes('['))
  .map(p=>'/staff'+('/'+p).slice(0,-9));
const paths = new Set(GUIDE.map(e=>e.href.split('?')[0]));
for (const path of paths) assert.ok(pages.includes(path), 'Broken guide link '+path);
for (const path of pages) {
  if (path==='/staff/templates' && readFileSync(root+'/templates/page.tsx','utf8').includes('const OPEN = false')) continue;
  assert.ok(index.some(p=>p.route===path) && guideFor('admin','ar').includes('→ '+path), 'Missing guide for '+path);
}
const question = 'انا عايز اغير رقم جوال واحد من العملاء و كمان الايميل حقته';
for (const role of ['admin','support','ops','finance']) {
  const ar = guideFor(role,'ar'), en = guideFor(role,'en');
  for (const q of [question,'فين تعديل بيانات العميل؟','كيف أعدّل إيميل العميل؟']) {
    const answer=profileHelp(q,role,'ar',null);
    for (const phrase of ['/staff/customers','تعديل بيانات العميل','حفظ التعديلات',role==='admin'||role==='support'?'أسفل بطاقة «بيانات العميل»':'أسفل رقم الجوال']) {
      assert.ok(answer.includes(phrase) && ar.includes(phrase),phrase);
    }
    assert.doesNotMatch(answer,/إيقاف|حذف/);
  }
  assert.match(profileHelp('How can I change a customer email?',role,'en',null),/Edit customer details/);
  assert.match(en,/Save changes/);
  assert.match(ar,/تحميل PDF/);
  assert.equal(ar.includes('تأكيد الفرق وإشعار العميل'),['admin','ops'].includes(role));
  assert.equal(ar.includes('/staff/agent-chats/quality'),role==='admin');
}
for (const q of ['كم رقم جوال العميل؟','عايز اغير رقم جوال العميل 1234','كيف أغير حالة فاتورة العميل؟','ليش ما اقدر اغير جوال العميل؟'])
  assert.equal(profileHelp(q,'admin','ar',null),undefined);
assert.equal(profileHelp(question,'pricing','ar',null),undefined);
console.log('PASS',paths.size,'console routes,',GUIDE.length,'guide entries, role-specific directions and lookup fallbacks');

const stub = (path, exports) => { load.cache[load.resolve(path)] = { loaded:true, exports }; };
const chatId='11111111-2222-4333-8444-555555555555';
const saved=[];
stub('server-only',{});
stub('@/modules/staff/session',{consoleStaff:async()=>({id:'staff',role:'admin',name:'Test'})});
stub('@/modules/assistant/tools',{toolsFor:()=>[{}],scopeFor:()=>({can:[],cannot:[]})});
stub('@/modules/assistant/articles',{articleTitles:async()=>[]});
stub('@/modules/assistant/usage',{allowance:async()=>({remaining:1})});
stub('@/modules/assistant/repo',{DAILY_LIMIT:10,assistantRepo:{
  askedToday:async()=>0,chat:async()=>true,add:async(...args)=>saved.push(args),
  messages:async()=>[{role:'assistant',content:'اذهب إلى بيانات التواصل.'}],
}});
let modelPrompt;
stub('@/modules/assistant/client',{assistantConfigured:()=>true,answer:async({messages,emit})=>{
  modelPrompt=messages[0].content;
  emit('model');
  return {text:'model'};
}});
const {POST}=load('@/app/api/assistant/route');
const ask=message=>POST(new Request('https://example.test/api/assistant',{method:'POST',body:JSON.stringify({message,locale:'ar',chatId,steps:true})}));
const response=await ask(question);
assert.equal(response.headers.get('x-chat-id'),chatId);
assert.equal(await response.text(),profileHelp(question,'admin','ar',null));
assert.equal(saved[1][2],'assistant');
assert.equal(modelPrompt,undefined);
assert.equal(await (await ask('كيف أؤكد فرق الحجم؟')).text(),'model');
assert.match(modelPrompt,/تأكيد الفرق وإشعار العميل/);
assert.match(modelPrompt,/أسفل بطاقة «بيانات العميل»/);
console.log('PASS: assistant endpoint, existing chat, saved response and current guide in model context');

const {missingFeature,featureTool,workflowRules}=load('@/modules/assistant/capabilities');
const missing='تواصل مع المطور لاضافة هذه الميزة';
for(const q of ['كيف أحذف حساب العميل نهائياً؟','كيف أربط النظام بتليجرام؟','هل يدعم النظام تسجيل الدخول ببصمة الوجه؟','هل يوجد ربط مع Chatwoot؟','Can I delete a customer?']) {
  assert.equal(await (await ask(q)).text(),missing,q);
  assert.equal(saved.at(-1)[3],missing);
}
for(const q of ['هل يمكن حذف فاتورة؟','كيف أحذف عميل من قائمة المتابعة؟','كيف احذف طلب من السلة','هل تم حذف العميل؟','متى تم حذف الطلب؟','كيف أحذف مهمة؟','ليس عندي صلاحية حذف الموظف','ما لقيت العميل','كيف أحذف حاوية؟','كيف اسجل دخول بواتساب؟']) {
  assert.equal(missingFeature(q),undefined,q);
}
const lookup=featureTool('ar');
const found=await lookup.run({role:'support'},{query:'تغيير موبايل العميل'});
assert.match(found.matches[0].steps,/تعديل بيانات العميل/);
assert.equal((await lookup.run({role:'support'},{query:'xyzunknown'})).status,'unknown');
assert.equal((await lookup.run({role:'support'},{query:'حذف عميل'})).status,'unsupported');
assert.doesNotMatch(JSON.stringify(await lookup.run({role:'support'},{query:'إضافة موظف'})),/\/staff\/team/);
assert.match(workflowRules('ar'),/بانتظار التسعير → تحت المراجعة/);
assert.match(workflowRules('en'),/Sea LCL.*Excel template: packing list/);
assert.match(modelPrompt,/تواصل مع المطور لاضافة هذه الميزة/);
assert.match(guideFor('admin','ar'),/حتى بعد الاعتماد/);
assert.match(guideFor('support','ar'),/أنشأتها بنفسك/);
console.log('PASS: exact unavailable-feature reply, role scope, synonym lookup, conditional actions, order transitions and document rules');
