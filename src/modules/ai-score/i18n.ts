const ar = {
  title: 'تقييم الجدية بالذكاء الاصطناعي', badge: 'AI',
  score: 'تقييم', rescore: 'إعادة التقييم', scoring: 'جارٍ التقييم…',
  nextStep: 'الخطوة التالية', scoredAt: 'تاريخ التقييم',
  error: 'تعذّر التقييم الآن، حاول بعد قليل', cooldown: 'تم التقييم للتو، انتظر دقيقة.',
};

const en: typeof ar = {
  title: 'AI seriousness score', badge: 'AI',
  score: 'Score', rescore: 'Score again', scoring: 'Scoring…',
  nextStep: 'Next step', scoredAt: 'Scored',
  error: 'Could not score right now, try again shortly', cooldown: 'Just scored, wait a minute.',
};

export const aiScoreDict = (locale: string) => (locale === 'en' ? en : ar);
export type AiScoreDict = typeof ar;

/** 70 and above is good, 40–69 is in between, below 40 is weak. */
export const aiTone = (score: number) => (score >= 70 ? 'success' : score >= 40 ? 'warning' : 'accent');
