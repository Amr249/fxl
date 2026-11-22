const ar = {
  label: 'بوابة العملاء',
  signUpLabel: 'حساب جديد',
  verifyLabel: 'التحقق',
  panelLabel: 'فليكس للخدمات اللوجستية',
  panel: 'من الصين إلى السعودية والسودان: شحن وتخليص وشراء وتتبّع، كله من حسابك.',
  noPassword: 'لا كلمات مرور: رمز لمرة واحدة صالح 5 دقائق.',
  staff: 'دخول الموظفين',
  signInTitle: 'تسجيل الدخول',
  signUpTitle: 'إنشاء حساب',
  verifyTitle: 'أدخل رمز التحقق',
  contact: 'تواصل معنا',
  home: 'فليكس للشحن، الصفحة الرئيسية',
};
const en: typeof ar = {
  label: 'Client portal',
  signUpLabel: 'New account',
  verifyLabel: 'Verification',
  panelLabel: 'FXL logistics',
  panel: 'China to Saudi Arabia and Sudan: shipping, clearance, buying and tracking, all from your account.',
  noPassword: 'No passwords: a one-time code valid for 5 minutes.',
  staff: 'Staff sign-in',
  signInTitle: 'Sign in',
  signUpTitle: 'Create an account',
  verifyTitle: 'Enter the code',
  contact: 'Contact us',
  home: 'FXL Shipping, home page',
};
export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type AuthDict = typeof ar;
