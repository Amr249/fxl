import { notFound } from 'next/navigation';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { templatesDict } from '@/modules/notify/admin-i18n';
import { customerEvents, defaultTemplate, placeholders } from '@/modules/notify/custom';
import { templateRows } from '@/modules/notify/overrides';
import { TemplateForm } from '@/modules/notify/template-form';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Badge, ButtonLink, Card, PageHead } from '@/ui';

export default async function StaffTemplatesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ e?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['admin']);
  // Owner's decision (2026-12-12): notification texts are managed by the developer only. The page is kept but closed; set to true to open it again.
  const OPEN = false;
  if (!OPEN) notFound();
  const t = templatesDict(locale);
  const saved = await templateRows();
  const base = `/${locale}/staff/templates`;
  // what is in force now, per language: the owner's title / text where there is one, else the built-in one written with its placeholders
  const events = customerEvents().map((event) => {
    const text = (l: 'ar' | 'en') => {
      const def = defaultTemplate(event, l);
      const r = saved.find((x) => x.event === event && x.locale === l);
      return { title: r?.title.trim() || def.title, body: r?.body.trim() || def.body, edited: !!(r?.title.trim() || r?.body.trim()) };
    };
    const [ar, en] = [text('ar'), text('en')];
    return { event, name: event === '_' ? t.other : defaultTemplate(event, locale).title, ar, en, edited: ar.edited || en.edited };
  });
  const editing = events.find((x) => x.event === sp.e);
  const list = pageSlice(events, pageNo(sp.page));

  return (
    <>
      <PageHead title={t.title} sub={t.sub} />
      <div className="flex flex-col gap-5">
        <Alert tone="info">{t.waNote}</Alert>
        {editing && (
          <Card label={editing.event === '_' ? undefined : editing.event} title={editing.name}
            action={<ButtonLink href={base} variant="outline" size="sm" icon="close">{t.close}</ButtonLink>}>
            {/* re-keyed when the stored text changes, so a reset shows the original text in the boxes */}
            <TemplateForm key={JSON.stringify([editing.ar, editing.en])} t={t} locale={locale} event={editing.event} vars={placeholders(editing.event)}
              current={{ ar: { title: editing.ar.title, body: editing.ar.body }, en: { title: editing.en.title, body: editing.en.body } }} />
          </Card>
        )}
        <Card pad={false} className="overflow-hidden">
          <ul className="divide-y divide-line">
            {list.rows.map((x) => (
              <li key={x.event} className="flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] text-ink">{x.name}</span>
                    {x.event !== '_' && <bdi dir="ltr" className="text-xs text-muted">{x.event}</bdi>}
                    <Badge tone={x.edited ? 'primary' : 'muted'}>{x.edited ? t.edited : t.builtIn}</Badge>
                  </span>
                  <ButtonLink href={pageHref(base, { e: x.event })(list.page)} variant="outline" size="sm">{t.edit}</ButtonLink>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {([['ar', x.ar], ['en', x.en]] as const).map(([l, v]) => (
                    <div key={l} dir={l === 'en' ? 'ltr' : 'rtl'} className="flex flex-col gap-1 rounded-xs bg-bg p-3">
                      <span className="text-sm text-ink">{v.title}</span>
                      <span className="text-sm leading-relaxed text-body">{v.body}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <Pager d={staffDict(locale)} page={list.page} total={list.total} size={PAGE_SIZE} href={pageHref(base, { e: editing?.event })} />
        </Card>
      </div>
    </>
  );
}
