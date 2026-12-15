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
export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type AuthDict = typeof ar;
