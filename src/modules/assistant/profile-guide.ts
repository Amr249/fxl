import pages from './console-index.json';
import { profileLabels } from '../leads/profile-labels';

const detail: { access:string[]; ar:string[]; en:string[]; editorCard?:{ ar?:string; en?:string } } | undefined = pages.find(p => p.route === '/staff/customers/[id]');
export function editorAvailable(locale: 'ar'|'en') {
  const labels = profileLabels[locale];
  return pages.some(p=>p.route==='/staff/customers') && !!detail?.editorCard?.[locale] && detail[locale].includes(labels.edit) && detail[locale].includes(labels.save);
}

export function profileSteps(compact: boolean, locale: 'ar' | 'en') {
  if (!editorAvailable(locale)) return [];
  const card = detail?.editorCard?.[locale];
  const { edit, save } = profileLabels[locale];
  if (locale === 'ar') return [
    compact ? 'افتح [العملاء](/staff/customers) واختر العميل المُسند إليك.' : 'من [العملاء](/staff/customers) ابحث بالاسم أو الجوال أو رقم الحساب وافتح العميل.',
    compact ? 'اضغط «' + edit + '» أسفل رقم الجوال.' : 'في تبويب «ملف العميل»، انزل إلى أسفل بطاقة «' + card + '» واضغط «' + edit + '». بطاقة «قنوات التواصل» للعرض فقط.',
    'عدّل الاسم أو الشركة أو الدولة أو الجوال أو البريد الإلكتروني، ثم اضغط «' + save + '».',
    'تغيير الجوال أو البريد ينهي جلسات العميل ويلغي توثيق وسيلة التواصل التي تغيّرت فقط.',
  ];
  return [
    compact ? 'Open [Customers](/staff/customers) and select your assigned customer.' : 'Open [Customers](/staff/customers), search by name, phone or account code and open the customer.',
    compact ? 'Click “' + edit + '” below the mobile number.' : 'On “Customer file”, click “' + edit + '” at the bottom of “' + card + '”. “Contact channels” is read-only.',
    'Update the name, company, country, mobile number or email and click “' + save + '”.',
    'Changing phone or email signs the customer out and clears verification only for the changed contact.',
  ];
}

// Use the same verified instructions for straightforward navigation questions even in older chats.
// Leave record lookups, troubleshooting and mixed requests to the normal model and permission-scoped tools.
export function profileHelp(message: string, role: string, locale: 'ar' | 'en', page: string | null) {
  if (!['admin','support','finance','ops'].includes(role)) return;
  const q = message.toLowerCase().replace(/[أإآ]/g,'ا').replace(/[\u064b-\u065fـ]/g,'');
  if (q.length > 180 || /[\d٠-٩@]|خطا|مشكله|مشكلة|ما اقدر|ما قدرت|ليش|لماذا|لا يظهر|مش ظاهر|مكرر|فاتور|شحن|اسناد|موظف|كلم[هة] المرور|حذف|error|fail|cannot|can't|why|password|invoice|assign|delete/.test(q)) return;
  if (!/عميل|عملاء|الزبون|customer|client/.test(q) && !/^\/staff\/customers\/[a-f0-9-]{36}$/i.test(page ?? '')) return;
  if (!/تعديل|اعدل|نعدل|تغيير|اغير|نغير|تحديث|احدث|edit|change|update/.test(q)) return;
  if (!/بيانات|جوال|هاتف|موبايل|تلفون|تليفون|ايميل|اميل|بريد|قنوات التواصل|اسم العميل|اسم الشرك|دولة العميل|phone|mobile|e-?mail|details|profile|customer name|company name/.test(q)) return;
  const lang = /[ء-ي]/.test(q) ? 'ar' : /[a-z]/.test(q) ? 'en' : locale;
  const steps = profileSteps(role === 'finance' || role === 'ops', lang);
  if (!steps.length || !detail?.access.includes(role)) return;
  return steps.slice(0,3).map((s,i) => (i+1) + '. ' + s).join('\n') + '\n\n' + steps[3];
}
