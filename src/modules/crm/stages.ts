import 'server-only';
import { cache } from 'react';
import { getDb, schema } from '@/db';
import { crmDict, STAGES, type Stage } from './i18n';

/** The renamed stages as stored (a stage with no row keeps its built-in name). */
export const stageRows = cache(async () => {
  const db = await getDb();
  return db.select().from(schema.crmStages);
});

/** Stage names to show, in the given language: the name management chose, else the built-in one. */
export const stageLabels = cache(async (locale: string): Promise<Record<Stage, string>> => {
  const rows = await stageRows();
  const en = locale !== 'ar';
  const built = crmDict(locale).stages;
  const out = {} as Record<Stage, string>;
  for (const k of STAGES) {
    const r = rows.find((x) => x.key === k);
    out[k] = (r && (en ? r.labelEn : r.labelAr).trim()) || built[k];
  }
  return out;
});

/** The CRM dictionary with the stage names management chose. Use it wherever a stage name is shown. */
export const crmDictWithStages = async (locale: string) => ({ ...crmDict(locale), stages: await stageLabels(locale) as Record<string, string> });
