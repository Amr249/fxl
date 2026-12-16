// Strings of the warehouse waybill ("bolisa"): the form, its state, and the fixed wording of FXL's paper slip.
const ar = {
  title: 'بوليصة الاستلام', open: 'عرض البوليصة', print: 'طباعة', back: 'رجوع', tab: 'بانتظار البوليصة أو الصور',
  mark: 'علامة الشحن', mode: 'نوع الشحن', modes: { sea: 'بحري', air: 'جوي' } as Record<string, string>, choose: 'اختر',
  pieces: 'عدد القطع', phone: 'رقم التواصل (المورد)', sizes: 'مقاسات الكراتين (سم)', sizesPh: '177×116×176', receivedOn: 'تاريخ الاستلام',
  goods: 'اسم المنتج', save: 'حفظ البوليصة',
  has: 'البوليصة جاهزة', needs: 'البوليصة ناقصة', hasPhotos: 'الصور مرفوعة', needsPhotos: 'الصور ناقصة', sent: 'أُرسلت للعميل',
  saved: 'تم حفظ البوليصة.', savedSent: 'تم حفظ البوليصة وإرسالها مع الصور للعميل.', photosSent: 'تم رفع الصور وإرسالها مع البوليصة للعميل.',
  left: 'تم تسجيل {no}. أكمل البوليصة وصور البضاعة، وتجد لها مهمة في مهامك.', photos: 'صور البضاعة',
  errors: { shippingMark: 'اكتب علامة الشحن.', mode: 'اختر نوع الشحن.', description: 'اكتب اسم المنتج.', cbm: 'اكتب الحجم (CBM).', receivedOn: 'التاريخ غير صحيح.' } as Record<string, string>,
};
const en: typeof ar = {
  title: 'Receiving waybill', open: 'View waybill', print: 'Print', back: 'Back', tab: 'Waiting for waybill or photos',
  mark: 'Shipping mark', mode: 'Shipping by', modes: { sea: 'Sea', air: 'Air' }, choose: 'Choose',
  pieces: 'Pieces', phone: 'Contact phone (supplier)', sizes: 'Carton sizes (cm)', sizesPh: '177×116×176', receivedOn: 'Received on',
  goods: 'Product name', save: 'Save waybill',
  has: 'Waybill ready', needs: 'Waybill missing', hasPhotos: 'Photos uploaded', needsPhotos: 'Photos missing', sent: 'Sent to the customer',
  saved: 'Waybill saved.', savedSent: 'Waybill saved and sent to the customer with the photos.', photosSent: 'Photos uploaded and sent to the customer with the waybill.',
  left: '{no} recorded. Complete the waybill and the photos; a task for it is in your tasks.', photos: 'Photos of the goods',
  errors: { shippingMark: 'Enter the shipping mark.', mode: 'Choose sea or air.', description: 'Enter the product name.', cbm: 'Enter the volume (CBM).', receivedOn: 'The date is not valid.' },
};
const zh: typeof en = {
  title: '进仓单', open: '查看进仓单', print: '打印', back: '返回', tab: '等待进仓单或照片',
  mark: '唛头', mode: '运输方式', modes: { sea: '海运', air: '空运' }, choose: '请选择',
  pieces: '件数', phone: '联系电话（供应商）', sizes: '箱规（厘米）', sizesPh: '177×116×176', receivedOn: '收货日期',
  goods: '品名', save: '保存进仓单',
  has: '进仓单已完成', needs: '进仓单缺失', hasPhotos: '照片已上传', needsPhotos: '照片缺失', sent: '已发送给客户',
  saved: '进仓单已保存。', savedSent: '进仓单已保存，并已连同照片发送给客户。', photosSent: '照片已上传，并已连同进仓单发送给客户。',
  left: '{no} 已登记。请补全进仓单和货物照片，相关任务已加入您的任务列表。', photos: '货物照片',
  errors: { shippingMark: '请填写唛头。', mode: '请选择海运或空运。', description: '请填写品名。', cbm: '请填写体积 (CBM)。', receivedOn: '日期无效。' },
};
export const waybillDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);

/** The paper slip's own labels (Chinese and Arabic), the warehouse phones and its note, the same in both languages of the portal. */
export const SLIP = {
  code: ['客户代码 Customer code', 'كود العميل'], date: ['收货日期', 'تاريخ الاستلام'], mark: ['唛头 Shipping mark', 'علامة الشحن'], phone: ['联系人电话', 'رقم التواصل'],
  pcs: ['总数量 (PCS)', 'عدد القطع'], kg: ['总重量 (KG)', 'مجموع الوزن'], ctns: ['件数 (CTNS)', 'عدد الكراتين'], mode: ['空运/海运', 'نوع الشحن بحري-جوي'],
  cbm: ['总体积 (CBM)', 'الوزن الحجمي'], goods: ['品名', 'اسم المنتج'], sizes: ['箱规长宽高', 'الحجم للكراتين'],
  air: ['空运', 'جوي', '13640838090'], sea: ['海运', 'بحري', '13640837393'],
  noteZh: '所有货物以及包装都必须有 made in china 标识，外箱唛头一定要贴有，请注意进仓单和装箱单一定要填写完整，否则仓库会拒收',
  noteAr: 'يرجى ملاحظة أنه يجب أن تحمل جميع البضائع والتغليف شعار "صنع في الصين"، ويجب وضع علامة الصندوق الخارجي عليها. يرجى ملء نموذج دخول المستودع وقائمة التعبئة بالكامل، وإلا سيرفض المستودع قبول البضائع.',
} as const;
