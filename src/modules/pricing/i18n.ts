// The price board speaks Arabic and Chinese (the price updater's desk); the admin page always shows Arabic.
import { fmtDate } from '@/lib/format';
import type { PriceLang } from './ports';

const ar = {
  title: 'لوحة التسعير', deskTitle: 'تحديث أسعار الحاويات', sub: 'أسعار الرحلات هنا تظهر في حاسبة بوابة العملاء وحاسبة الموقع.',
  signOut: 'تسجيل الخروج',
  account: { open: 'الحساب', back: 'العودة إلى الأسعار', username: 'اسم المستخدم', password: 'كلمة المرور', next: 'كلمة المرور الجديدة', show: 'إظهار كلمة المرور', hide: 'إخفاء كلمة المرور', save: 'حفظ', setPassword: 'تغيير',
    saved: 'تم الحفظ.', passwordSaved: 'تم تغيير كلمة المرور.', short: 'كلمة المرور 8 أحرف على الأقل.', badUsername: 'اسم المستخدم: 3 إلى 32 حرفا إنجليزيا صغيرا أو رقما أو . _ -', taken: 'اسم المستخدم مستخدم.', failed: 'تعذّر الحفظ.' },
  tiles: { available: 'رحلات متاحة', soon: 'تنتهي خلال 3 أيام', expired: 'رحلات منتهية', last: 'آخر تحديث', never: 'لا يوجد', by: 'بواسطة' },
  filter: { find: 'الميناء أو شركة الشحن', clear: 'مسح البحث', dest: 'ميناء الوصول', load: 'ميناء الشحن', status: 'الحالة', all: 'الكل', apply: 'عرض', reset: 'إلغاء التصفية' },
  status: { all: 'الكل', available: 'متاحة', expired: 'منتهية', hidden: 'مخفية' },
  cols: {
    dest: 'ميناء الوصول', load: 'ميناء الشحن', carrier: 'شركة الشحن البحري', depart: 'تاريخ المغادرة', arrive: 'تاريخ الوصول', transit: 'مدة الرحلة',
    p20: 'سعر 20 قدم (20GP)', p40: 'سعر 40 قدم عالية (40HQ)', acd: 'رسوم ACD', trucking: 'رسوم النقل بالشاحنة', portFee: 'رسوم الميناء',
    status: 'الحالة', updated: 'آخر تعديل', note: 'ملاحظة', line: 'السطر', problems: 'ملاحظات القراءة',
  },
  days: '{n} يوم',
  pager: { prev: 'السابق', next: 'التالي', of: 'صفحة {p} من {n}', total: '{n} نتيجة', range: 'عرض {from} إلى {to} من {n}', label: 'التنقل بين الصفحات' },
  trips: 'الرحلات', empty: 'لا توجد رحلات.', emptySub: 'أضف رحلة أو استورد ملف Excel.',
  add: 'إضافة رحلة', addHint: 'رحلة جديدة', save: 'حفظ', cancel: 'إلغاء', edit: 'تعديل', duplicate: 'تكرار', hide: 'إخفاء', show: 'إظهار', delete: 'حذف',
  confirmDelete: 'حذف هذه الرحلة نهائيا؟', amount: 'المبلغ', currency: 'العملة',
  fees: 'الرسوم', short: { acd: 'ACD', trucking: 'الشاحنة', port: 'الميناء', arrive: 'الوصول' },
  wizard: {
    newTitle: 'إضافة رحلة', editTitle: 'تعديل الرحلة', next: 'التالي', back: 'السابق', publish: 'نشر الرحلة', optional: 'اختياري',
    steps: [['المسار', ''], ['المواعيد', ''], ['أسعار الحاويات', 'أدخل سعر حجم واحد على الأقل.'], ['الرسوم', 'اترك الحقل فارغا إذا لم توجد رسوم.'], ['المراجعة', '']] as [string, string][],
    needDepart: 'أدخل تاريخ المغادرة', choose: 'اختر', otherPort: 'ميناء آخر', portName: 'اسم الميناء', perShipment: 'لكل شحنة', perContainer: 'لكل حاوية', noteHint: 'للفريق فقط، لا يراها العميل.',
    past: 'تاريخ المغادرة مضى، فلن تظهر الرحلة للعملاء.',
  },
  import: {
    title: 'استيراد Excel', open: 'استيراد Excel', pick: 'اختر ملف الأسعار (.xlsx أو .csv)', hint: 'يُقرأ الملف في المتصفح ولا يُحفظ شيء قبل الضغط على نشر.',
    preview: 'معاينة', reading: 'جار قراءة الملف...', unreadable: 'تعذرت قراءة الملف. تأكد أنه ملف Excel (.xlsx) أو CSV.', none: 'لم نجد رحلات في الملف.',
    summary: '{ok} رحلة جاهزة للنشر، {bad} تحتاج تصحيحا.', excluded: 'الصفوف التي فيها ملاحظات لا تُنشر حتى تُصحَّح.',
    mode: 'طريقة النشر', modeAdd: 'إضافة إلى الرحلات الحالية', modeReplace: 'استبدال: إخفاء الرحلات المتاحة لنفس موانئ الوصول ثم الإضافة',
    publish: 'نشر', fix: 'تصحيح', apply: 'تطبيق', remove: 'استبعاد', ready: 'جاهز', close: 'إغلاق', tooMany: 'الملف يحتوي أكثر من {n} رحلة.',
    noHeader: 'لم نجد صف العناوين، فاعتمدنا ترتيب الأعمدة الأصلي (A إلى J).',
  },
  problems: {
    dest: 'ميناء الوصول ناقص', load: 'ميناء الشحن ناقص', carrier: 'شركة الشحن ناقصة', depart: 'تاريخ المغادرة غير مقروء', arrive: 'تاريخ الوصول غير مقروء',
    arriveBefore: 'تاريخ الوصول قبل المغادرة', price: 'لا يوجد سعر', price20: 'سعر 20 قدم غير مقروء', price40: 'سعر 40 قدم غير مقروء',
    acdFee: 'رسوم ACD غير مقروءة', truckingFee: 'رسوم النقل غير مقروءة', portFee: 'رسوم الميناء غير مقروءة',
  },
  history: {
    title: 'سجل التغييرات', empty: 'لا توجد تغييرات بعد.', when: 'الوقت', who: 'الموظف', what: 'التغيير', system: 'النظام',
    create: 'إضافة رحلة', update: 'تعديل', hide: 'إخفاء', show: 'إظهار', delete: 'حذف رحلة', import: 'استيراد Excel',
    imported: 'أُضيفت {added} رحلة', importedHidden: 'وأُخفيت {hidden} رحلة سابقة', modeAdd: 'إضافة', modeReplace: 'استبدال', none: 'فارغ',
  },
  ok: { created: 'أُضيفت الرحلة.', saved: 'حُفظ التعديل.', same: 'لا يوجد تغيير.', hidden: 'أُخفيت الرحلة.', shown: 'أُظهرت الرحلة.', deleted: 'حُذفت الرحلة.', imported: 'نُشرت {added} رحلة.', importedHidden: 'نُشرت {added} رحلة وأُخفيت {hidden} رحلة سابقة.' },
  errors: { generic: 'تعذر الحفظ. حاول مرة أخرى.', notFound: 'الرحلة غير موجودة.', invalid: 'راجع بيانات الرحلة.', empty: 'لا توجد رحلات صالحة للنشر.' },
};

const zh: typeof ar = {
  title: '运价看板', deskTitle: '整柜运价更新', sub: '此处的船期运价会显示在客户门户和网站的运价计算器中。',
  signOut: '退出登录',
  account: { open: '账户', back: '返回运价', username: '用户名', password: '密码', next: '新密码', show: '显示密码', hide: '隐藏密码', save: '保存', setPassword: '修改',
    saved: '已保存。', passwordSaved: '密码已修改。', short: '密码至少 8 位。', badUsername: '用户名：3 到 32 位小写英文字母、数字或 . _ -', taken: '用户名已被使用。', failed: '保存失败。' },
  tiles: { available: '有效船期', soon: '3 天内到期', expired: '已过期船期', last: '最近更新', never: '暂无', by: '操作人' },
  filter: { find: '港口或船公司', clear: '清除搜索', dest: '目的港', load: '起运港', status: '状态', all: '全部', apply: '筛选', reset: '清除筛选' },
  status: { all: '全部', available: '有效', expired: '已过期', hidden: '已隐藏' },
  cols: {
    dest: '目的港', load: '起运港', carrier: '船公司', depart: '开船日', arrive: '到港日', transit: '航程',
    p20: '20GP 运价', p40: '40HQ 运价', acd: 'ACD 费', trucking: '拖车费', portFee: '港杂费',
    status: '状态', updated: '最近修改', note: '备注', line: '行号', problems: '识别问题',
  },
  days: '{n} 天',
  pager: { prev: '上一页', next: '下一页', of: '第 {p} / {n} 页', total: '共 {n} 条', range: '第 {from}–{to} 条，共 {n} 条', label: '分页' },
  trips: '船期', empty: '暂无船期。', emptySub: '请新增船期或导入 Excel。',
  add: '新增船期', addHint: '新船期', save: '保存', cancel: '取消', edit: '修改', duplicate: '复制', hide: '隐藏', show: '显示', delete: '删除',
  confirmDelete: '确定永久删除这条船期吗？', amount: '金额', currency: '币种',
  fees: '费用', short: { acd: 'ACD', trucking: '拖车', port: '港杂', arrive: '到港' },
  wizard: {
    newTitle: '新增船期', editTitle: '修改船期', next: '下一步', back: '上一步', publish: '发布船期', optional: '选填',
    steps: [['航线', ''], ['日期', ''], ['集装箱运价', '至少填写一种箱型的价格。'], ['费用', '没有费用可留空。'], ['核对', '']],
    needDepart: '请填写开船日', choose: '请选择', otherPort: '其他港口', portName: '港口名称', perShipment: '每票', perContainer: '每个集装箱', noteHint: '仅内部可见，客户看不到。',
    past: '开船日已过，客户将看不到该船期。',
  },
  import: {
    title: '导入 Excel', open: '导入 Excel', pick: '选择运价文件（.xlsx 或 .csv）', hint: '文件只在浏览器中读取，点击“发布”之前不会保存任何内容。',
    preview: '预览', reading: '正在读取文件...', unreadable: '无法读取文件，请确认是 Excel（.xlsx）或 CSV 文件。', none: '文件中没有找到船期。',
    summary: '{ok} 条可发布，{bad} 条需要修正。', excluded: '有问题的行在修正之前不会发布。',
    mode: '发布方式', modeAdd: '追加到现有船期', modeReplace: '替换：先隐藏相同目的港的有效船期，再导入',
    publish: '发布', fix: '修正', apply: '确定', remove: '移除', ready: '可发布', close: '关闭', tooMany: '文件中的船期超过 {n} 条。',
    noHeader: '未找到表头行，已按原表的列顺序（A 至 J）读取。',
  },
  problems: {
    dest: '缺少目的港', load: '缺少起运港', carrier: '缺少船公司', depart: '开船日无法识别', arrive: '到港日无法识别',
    arriveBefore: '到港日早于开船日', price: '没有运价', price20: '20GP 运价无法识别', price40: '40HQ 运价无法识别',
    acdFee: 'ACD 费无法识别', truckingFee: '拖车费无法识别', portFee: '港杂费无法识别',
  },
  history: {
    title: '修改记录', empty: '暂无修改记录。', when: '时间', who: '操作人', what: '变更内容', system: '系统',
    create: '新增船期', update: '修改', hide: '隐藏', show: '显示', delete: '删除船期', import: '导入 Excel',
    imported: '新增 {added} 条船期', importedHidden: '并隐藏 {hidden} 条原有船期', modeAdd: '追加', modeReplace: '替换', none: '空',
  },
  ok: { created: '船期已新增。', saved: '修改已保存。', same: '没有变化。', hidden: '船期已隐藏。', shown: '船期已显示。', deleted: '船期已删除。', imported: '已发布 {added} 条船期。', importedHidden: '已发布 {added} 条船期，并隐藏 {hidden} 条原有船期。' },
  errors: { generic: '保存失败，请重试。', notFound: '该船期不存在。', invalid: '请检查船期信息。', empty: '没有可发布的船期。' },
};

export type PricingDict = typeof ar;
export const pricingDict = (lang: PriceLang): PricingDict => (lang === 'zh' ? zh : ar);
export const priceLangOf = (v: unknown): PriceLang => (v === 'zh' ? 'zh' : 'ar');

/** A calendar day ("YYYY-MM-DD"). Chinese: M月D日, with the year when asked for or when it is not `thisYear`. */
export function fmtDay(day: string | null | undefined, lang: PriceLang, year: boolean | string = true): string {
  if (!day) return '—';
  const [y, m, d] = day.split('-').map(Number);
  if (lang === 'zh') return (year === true || (typeof year === 'string' && !day.startsWith(year)) ? `${y}年` : '') + `${m}月${d}日`;
  return fmtDate(`${day}T12:00:00+03:00`, 'ar');
}
/** A moment, in Saudi time. */
export function fmtMoment(at: Date | string, lang: PriceLang): string {
  if (lang === 'ar') return fmtDate(at, 'ar', true);
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Riyadh', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(at));
}
