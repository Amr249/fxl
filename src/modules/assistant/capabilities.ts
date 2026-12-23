import { getDict } from '@/lib/i18n';
import { canMove, ORDER_STATUSES } from '../orders/machine';
import { acdDocsFor, docsAtSend, shipmentDocsFor } from '../orders/required-docs';
import { GUIDE } from './guide';
import { consoleGuide, hasPage, terms } from './console-guide';
import pages from './console-index.json';
import type { AssistantTool } from './tools';

export const MISSING_FEATURE = 'تواصل مع المطور لاضافة هذه الميزة';
type Lang = 'ar' | 'en';
const normalize = (s:string) => s.toLowerCase().replace(/[إأآ]/g,'ا').replace(/[ً-ْـ]/g,'').replace(/\s+/g,' ').trim();

// Only explicit, product-wide absences. A missing search hit is not evidence of absence.
const unsupported = [
  { area:'customers', match:/(?:احذف|حذف|امسح|مسح) (?:حساب )?(?:ال)?(?:عميل|عملاء)(?: |$)|delete (?:a |the )?customer\b/, action:/حذف (?:حساب )?(?:ال)?عميل|delete customer/ },
  { area:'team', match:/(?:احذف|حذف|امسح|مسح) (?:حساب )?(?:ال)?موظف(?: |$)|delete (?:a |the )?(staff|employee)\b/, action:/حذف (?:حساب )?(?:ال)?موظف|delete (staff|employee)/ },
  { area:'orders', match:/(?:احذف|حذف|امسح|مسح) (?:ال)?طلب(?: |$)|delete (?:an |the )?order\b/, action:/حذف (?:ال)?طلب|delete order/ },
];
const integrations = [/chatwoot|شات ?(?:ووت|وود|هود)/, /telegram|ت[يل]ل?ي?جرام|تلغرام|تيليغرام/, /paypal|باي بال/, /face ?id|بصم[هة] الوجه/];

export function missingFeature(message:string) {
  const q=normalize(message).replace(/[؟?.!]+$/,'');
  if (q.length>140 || /[\d٠-٩@]|مشكلة|خطا|صلاحي|سجل|اخر من|ماذا يحدث|هل تم|ماذا لو|اذا|عمليه|عملية|تم حذف|اختفى|لماذا|ليش|مين |من قام|متى|هل تم|بديل|بدلا|استرج|استعاد|ام الغ| و(?:كيف|هل|ايش|اغير|اعدل|الغ)|error|permission|why |who |recover|instead| or | and /.test(q)) return;
  const item=unsupported.find(x=>x.match.test(q));
  if (item && !/طلب (?:عرض|اجازة|استرجاع|حذف)|من (?!النظام|المنصة|لوحة التحكم)|حذف (?:ال)?طلب (?:ال)?(?:تسعير|تعديل|دعم)|بند|مرفق|مسودة|draft|item|from |attachment/.test(q)) {
    // Retire the shortcut as soon as a corresponding action is present in a release.
    const implemented=pages.some(p=>p.route.startsWith('/staff/'+item.area) &&
      [...p.ar,...p.en].some(s=>item.action.test(normalize(s))));
    if (!implemented) return MISSING_FEATURE;
  }
  const integration=integrations.find(r=>r.test(q));
  if (integration && /اربط|ربط|تفعيل|يدعم|دعم |تكامل|تسجيل الدخول|اسجل دخول|ادفع|الدفع|اشعارات|هل يوجد|هل في|هل يتوفر|فيه ميزة|integrat|connect|support|enable|sign in/.test(q)
      && !pages.some(p=>[p.route,...p.ar,...p.en].some(s=>integration.test(normalize(s))))) return MISSING_FEATURE;
}

// Derive transitions and document requirements from the same functions as the forms and services.
export function workflowRules(locale:Lang) {
  const names = getDict(locale).orders.status;
  const transitions = ORDER_STATUSES.map(from=>{
    const moves = ORDER_STATUSES.filter(to=>canMove(from,to,'staff')).map(to=>names[to]);
    return names[from]+' → '+(moves.join(', ') || 'terminal');
  });
  const documents = { purchase_invoice:'purchase invoice', supplier_invoice:'commercial invoice', origin:'origin certificate', packing:'packing list', bl:'bill of lading' };
  const docs = [true,false].map(lcl=>[
    lcl?'Sea LCL':'Other international shipments',
    'at order submission with completed FXL Excel template: '+docsAtSend('template',lcl).map(k=>documents[k]).join(', '),
    'at submission with supplier contact (name and mobile required, notes optional): '+(docsAtSend('contact',lcl).map(k=>documents[k]).join(', ')||'none'),
    'before shipment creation: '+shipmentDocsFor(lcl).map(k=>documents[k]).join(', '),
    'ACD: '+acdDocsFor(lcl).map(k=>documents[k]).join(', '),
  ].join(' / '));
  return [
    'Order staff transitions (subject to role and record access, never infer a button). Submitting drafts and accepting or rejecting quotes by staff is on behalf of the customer only.',
    ...transitions,
    'A new submitted order awaits pricing. A rejected offer can be revised. Acceptance creates a draft invoice pending approval. Approval does not send an invoice. Finance/management invoices are pre-approved. Editing invoice lines is locked after approval. Sending an approved invoice makes it unpaid.',
    ...docs,
  ].join('\n');
}

export function featureTool(locale:Lang): AssistantTool {
  return {
    name:'find_feature',
    description:'Search the deployed staff interface and workflows by action and object. Use short generic keywords without record IDs or personal data. An unknown result is inconclusive.',
    parameters:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false},
    async run(me,args) {
      const query=typeof args.query==='string'?args.query.trim().slice(0,160):'';
      if (!query) return {status:'unknown'};
      if (missingFeature(query)) return {status:'unsupported',reply:MISSING_FEATURE};
      const words=new Set(terms(query));
      const matches=GUIDE.filter(e=>e.roles.some(role=>role===me.role || (role==='finance' && me.role==='admin')) && hasPage(e.href,me.role))
        .map(e=>({href:e.href,steps:e[locale],score:new Set(terms(e.ar+' '+e.en+' '+e.href).filter(t=>words.has(t))).size}))
        .filter(e=>e.score && e.steps).sort((a,b)=>b.score-a.score).slice(0,5);
      const labels=consoleGuide(me.role,locale,null,query);
      return {status:matches.length||labels?'candidates':'unknown',matches,labels};
    },
  };
}
