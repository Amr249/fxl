const ar = {
  label: '',
  signUpLabel: 'حساب جديد',
  verifyLabel: 'التحقق',
  panelLabel: 'فليكس للخدمات اللوجستية',
  panel: 'من الصين إلى السعودية والسودان: شحن وتخليص وشراء وتتبّع، كله من حسابك.',
  noPassword: 'الرمز للتحقق عند إنشاء الحساب فقط، وبعدها تدخل بكلمة المرور.',
  staff: 'دخول الموظفين',
  signInTitle: 'تسجيل الدخول',
  signUpTitle: 'إنشاء حساب',
  verifyTitle: 'أدخل رمز التحقق',
  contact: 'تواصل معنا',
  home: 'فليكس للشحن، الصفحة الرئيسية',
};
const en: typeof ar = {
  label: '',
  signUpLabel: 'New account',
  verifyLabel: 'Verification',
  panelLabel: 'FXL logistics',
  panel: 'China to Saudi Arabia and Sudan: shipping, clearance, buying and tracking, all from your account.',
  noPassword: 'The code only checks a new account; after that you sign in with your password.',
  staff: 'Staff sign-in',
  signInTitle: 'Sign in',
  signUpTitle: 'Create an account',
  verifyTitle: 'Enter the code',
  contact: 'Contact us',
  home: 'FXL Shipping, home page',
};
const zh: typeof en = {
  label: '',
  signUpLabel: '新账户',
  verifyLabel: '验证',
  panelLabel: 'FXL 物流',
  panel: '从中国到沙特阿拉伯和苏丹：运输、清关、采购和追踪，一个账户全部搞定。',
  noPassword: '验证码仅用于验证新账户，之后请使用密码登录。',
  staff: '员工登录',
  signInTitle: '登录',
  signUpTitle: '注册账户',
  verifyTitle: '输入验证码',
  contact: '联系我们',
  home: 'FXL 物流首页',
};
export const dict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type AuthDict = typeof ar;
