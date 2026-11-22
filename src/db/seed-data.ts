// Reference data loaded into an empty database. Staff can edit it later.
type City = [country: string, region: string | null, ar: string, en: string];
type Port = [country: string, kind: 'sea' | 'air' | 'dry', ar: string, en: string, code: string];

export const CITIES: City[] = [
  // China: pickup cities (the team picks the warehouse)
  ['CN', null, 'قوانغتشو', 'Guangzhou'], ['CN', null, 'إيوو', 'Yiwu'], ['CN', null, 'شنتشن', 'Shenzhen'],
  ['CN', null, 'فوشان', 'Foshan'], ['CN', null, 'دونغقوان', 'Dongguan'], ['CN', null, 'نينغبو', 'Ningbo'],
  ['CN', null, 'شنغهاي', 'Shanghai'], ['CN', null, 'شيامن', 'Xiamen'], ['CN', null, 'تشينغداو', 'Qingdao'],
  // Saudi Arabia
  ['SA', 'الرياض', 'الرياض', 'Riyadh'], ['SA', 'الرياض', 'الخرج', 'Al Kharj'], ['SA', 'الرياض', 'الدوادمي', 'Ad Dawadimi'],
  ['SA', 'الرياض', 'المجمعة', 'Al Majmaah'], ['SA', 'الرياض', 'الزلفي', 'Az Zulfi'], ['SA', 'الرياض', 'وادي الدواسر', 'Wadi Ad Dawasir'],
  ['SA', 'مكة المكرمة', 'جدة', 'Jeddah'], ['SA', 'مكة المكرمة', 'مكة المكرمة', 'Makkah'], ['SA', 'مكة المكرمة', 'الطائف', 'Taif'],
  ['SA', 'مكة المكرمة', 'رابغ', 'Rabigh'], ['SA', 'مكة المكرمة', 'القنفذة', 'Al Qunfudhah'],
  ['SA', 'المدينة المنورة', 'المدينة المنورة', 'Madinah'], ['SA', 'المدينة المنورة', 'ينبع', 'Yanbu'], ['SA', 'المدينة المنورة', 'العلا', 'AlUla'],
  ['SA', 'المنطقة الشرقية', 'الدمام', 'Dammam'], ['SA', 'المنطقة الشرقية', 'الخبر', 'Khobar'], ['SA', 'المنطقة الشرقية', 'الظهران', 'Dhahran'],
  ['SA', 'المنطقة الشرقية', 'الجبيل', 'Jubail'], ['SA', 'المنطقة الشرقية', 'الأحساء', 'Al Ahsa'], ['SA', 'المنطقة الشرقية', 'القطيف', 'Qatif'],
  ['SA', 'المنطقة الشرقية', 'حفر الباطن', 'Hafar Al Batin'], ['SA', 'المنطقة الشرقية', 'الخفجي', 'Khafji'],
  ['SA', 'القصيم', 'بريدة', 'Buraydah'], ['SA', 'القصيم', 'عنيزة', 'Unaizah'], ['SA', 'القصيم', 'الرس', 'Ar Rass'],
  ['SA', 'حائل', 'حائل', 'Hail'], ['SA', 'تبوك', 'تبوك', 'Tabuk'], ['SA', 'تبوك', 'ضبا', 'Duba'],
  ['SA', 'الحدود الشمالية', 'عرعر', 'Arar'], ['SA', 'الحدود الشمالية', 'رفحاء', 'Rafha'], ['SA', 'الحدود الشمالية', 'طريف', 'Turaif'],
  ['SA', 'جازان', 'جازان', 'Jazan'], ['SA', 'جازان', 'صبيا', 'Sabya'], ['SA', 'جازان', 'أبو عريش', 'Abu Arish'],
  ['SA', 'نجران', 'نجران', 'Najran'], ['SA', 'نجران', 'شرورة', 'Sharurah'],
  ['SA', 'الباحة', 'الباحة', 'Al Bahah'], ['SA', 'الجوف', 'سكاكا', 'Sakaka'], ['SA', 'الجوف', 'القريات', 'Al Qurayyat'],
  ['SA', 'عسير', 'أبها', 'Abha'], ['SA', 'عسير', 'خميس مشيط', 'Khamis Mushait'], ['SA', 'عسير', 'بيشة', 'Bisha'],
  // Sudan
  ['SD', 'البحر الأحمر', 'بورتسودان', 'Port Sudan'], ['SD', 'الخرطوم', 'الخرطوم', 'Khartoum'], ['SD', 'الخرطوم', 'أم درمان', 'Omdurman'],
  ['SD', 'الخرطوم', 'الخرطوم بحري', 'Khartoum North'], ['SD', 'الجزيرة', 'ود مدني', 'Wad Madani'], ['SD', 'كسلا', 'كسلا', 'Kassala'],
  ['SD', 'القضارف', 'القضارف', 'Gedaref'], ['SD', 'نهر النيل', 'عطبرة', 'Atbara'], ['SD', 'نهر النيل', 'شندي', 'Shendi'],
  ['SD', 'الشمالية', 'دنقلا', 'Dongola'], ['SD', 'النيل الأبيض', 'كوستي', 'Kosti'], ['SD', 'شمال كردفان', 'الأبيض', 'El Obeid'],
  ['SD', 'سنار', 'سنار', 'Sennar'],
  // UAE, Kuwait, Oman (markets listed on the website; see Business Data/BUSINESS-LOGIC.md)
  ['AE', 'دبي', 'دبي', 'Dubai'], ['AE', 'أبوظبي', 'أبوظبي', 'Abu Dhabi'], ['AE', 'الشارقة', 'الشارقة', 'Sharjah'],
  ['AE', 'عجمان', 'عجمان', 'Ajman'], ['AE', 'رأس الخيمة', 'رأس الخيمة', 'Ras Al Khaimah'], ['AE', 'أبوظبي', 'العين', 'Al Ain'],
  ['KW', 'العاصمة', 'مدينة الكويت', 'Kuwait City'], ['KW', 'حولي', 'حولي', 'Hawalli'], ['KW', 'الفروانية', 'الفروانية', 'Farwaniya'],
  ['KW', 'الأحمدي', 'الأحمدي', 'Ahmadi'], ['KW', 'الجهراء', 'الجهراء', 'Jahra'],
  ['OM', 'مسقط', 'مسقط', 'Muscat'], ['OM', 'شمال الباطنة', 'صحار', 'Sohar'], ['OM', 'ظفار', 'صلالة', 'Salalah'],
  ['OM', 'الداخلية', 'نزوى', 'Nizwa'], ['OM', 'جنوب الباطنة', 'الرستاق', 'Rustaq'],
];

export const PORTS: Port[] = [
  ['SA', 'sea', 'ميناء جدة الإسلامي', 'Jeddah Islamic Port', 'SAJED'],
  ['SA', 'sea', 'ميناء الملك عبدالعزيز بالدمام', 'King Abdulaziz Port, Dammam', 'SADMM'],
  ['SA', 'dry', 'الميناء الجاف بالرياض', 'Riyadh Dry Port', 'SARUH'],
  ['SA', 'sea', 'ميناء ينبع التجاري', 'Yanbu Commercial Port', 'SAYNB'],
  ['SA', 'air', 'مطار الملك خالد الدولي - الرياض', 'King Khalid Intl Airport, Riyadh', 'RUH'],
  ['SA', 'air', 'مطار الملك عبدالعزيز الدولي - جدة', 'King Abdulaziz Intl Airport, Jeddah', 'JED'],
  ['SA', 'air', 'مطار الملك فهد الدولي - الدمام', 'King Fahd Intl Airport, Dammam', 'DMM'],
  ['SD', 'sea', 'ميناء بورتسودان', 'Port Sudan Seaport', 'SDPZU'],
  ['SD', 'air', 'مطار بورتسودان الدولي', 'Port Sudan New Intl Airport', 'PZU'],
  ['AE', 'sea', 'ميناء جبل علي', 'Jebel Ali Port', 'AEJEA'],
  ['AE', 'sea', 'ميناء خليفة - أبوظبي', 'Khalifa Port, Abu Dhabi', 'AEKHL'],
  ['AE', 'air', 'مطار دبي الدولي', 'Dubai Intl Airport', 'DXB'],
  ['KW', 'sea', 'ميناء الشويخ', 'Shuwaikh Port', 'KWSWK'],
  ['KW', 'sea', 'ميناء الشعيبة', 'Shuaiba Port', 'KWSAA'],
  ['KW', 'air', 'مطار الكويت الدولي', 'Kuwait Intl Airport', 'KWI'],
  ['OM', 'sea', 'ميناء صحار', 'Sohar Port', 'OMSOH'],
  ['OM', 'sea', 'ميناء السلطان قابوس - مسقط', 'Sultan Qaboos Port, Muscat', 'OMMCT'],
  ['OM', 'sea', 'ميناء صلالة', 'Salalah Port', 'OMSLL'],
  ['OM', 'air', 'مطار مسقط الدولي', 'Muscat Intl Airport', 'MCT'],
];
