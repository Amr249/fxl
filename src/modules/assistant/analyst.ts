import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { datasetsFor, type Dataset, type DataRole, type Field } from './datasets';

// The general analyst: one tool that counts, sums, averages, groups, filters and lists any area of the company.
// The model only names things from datasets.ts; every value it gives travels as a bound parameter, never as SQL.

const OPS = ['=', '!=', '>', '>=', '<', '<=', 'contains', 'in', 'empty', 'not_empty'] as const;
const GRAINS = ['day', 'week', 'month', 'quarter', 'year'] as const;
const FNS = ['count', 'sum', 'avg', 'min', 'max', 'distinct', 'percent'] as const;
const MAX_ROWS = 50;
const TODAY = `(now() at time zone 'Asia/Riyadh')::date`;

const scalar = z.union([z.string(), z.number(), z.boolean()]);
const listOf = (max: number) => z.union([z.string(), z.array(z.string()).max(max)]).optional();

export const analystArgs = z.strictObject({
  dataset: z.string(),
  filters: z.array(z.strictObject({ field: z.string(), op: z.enum(OPS).optional(), value: z.union([scalar, z.array(scalar).max(30)]).optional() })).max(10).optional()
    .describe('Every condition must hold. op defaults to "=". Days are YYYY-MM-DD, or YYYY-MM with "=" for a whole month, or "today". Yes/no fields take true or false. "in" takes a list. "empty" / "not_empty" take no value. Text is compared without upper/lower case; use "contains" for part of a name.'),
  group_by: listOf(3).describe('Field names to group by. A day field may carry a period: "created_on:month", "created_on:week", "created_on:day", "created_on:quarter", "created_on:year".'),
  metrics: listOf(8).describe('What to compute: "count"; "count:FIELD" (rows where a yes/no field is true, or a field is filled); "percent:FIELD" (share of rows where a yes/no field is true); "distinct:FIELD"; "sum:FIELD", "avg:FIELD", "min:FIELD", "max:FIELD". Leave empty, with no group_by, to LIST the records themselves.'),
  columns: listOf(14).describe('Only when listing records: the fields to show. Default: the usual ones.'),
  sort_by: z.string().optional().describe('A field, or one of the metrics exactly as written, to order by.'),
  order: z.enum(['asc', 'desc']).optional().describe('Default desc (newest or biggest first).'),
  limit: z.number().int().min(1).max(200).optional().describe('Default 20, at most 50.'),
});
type Args = z.output<typeof analystArgs>;
type Filter = NonNullable<Args['filters']>[number];

const arr = (v: string | string[] | undefined) => (v === undefined ? [] : (Array.isArray(v) ? v : v.split(',')).map((x) => x.trim()).filter(Boolean));
const KINDS: [Field['k'], string][] = [['text', 'text'], ['num', 'numbers'], ['day', 'days'], ['bool', 'yes/no']];

/** The list of areas and fields, written once into the tool description of each role. */
export function catalog(role: string): string {
  return Object.entries(datasetsFor(role)).map(([name, d]) => {
    const of = (k: Field['k']) => Object.entries(d.fields).filter(([, v]) => v.k === k).map(([f, v]) => `${f}${v.note ? ` (${v.note})` : ''}`).join(', ');
    return `${name} = ${d.about}. ${KINDS.map(([k, label]) => [label, of(k)]).filter(([, l]) => l).map(([label, l]) => `${label}: ${l}`).join('; ')}`;
  }).join('\n');
}

class Bad extends Error { constructor(public detail: Record<string, unknown>) { super('bad'); } }
const fieldOf = (d: Dataset, name: string): Field => {
  const f = d.fields[name];
  if (!f) throw new Bad({ error: 'unknown_field', field: name, fields: Object.keys(d.fields) });
  return f;
};

/** SQL text with `:me` bound to the employee. */
function bind(text: string, me: string): SQL {
  const parts = text.split(/:me\b/);
  const out: SQL[] = [];
  parts.forEach((p, i) => { if (i) out.push(sql`${me}::uuid`); out.push(sql.raw(p)); });
  return sql.join(out, sql.raw(''));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (v: string) => DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

function condition(d: Dataset, f: Filter): SQL {
  const field = fieldOf(d, f.field);
  const x = sql.raw(`(${field.sql})`);
  const op = f.op ?? '=';
  if (op === 'empty') return field.k === 'text' ? sql`coalesce(${x}::text, '') = ''` : sql`${x} is null`;
  if (op === 'not_empty') return field.k === 'text' ? sql`coalesce(${x}::text, '') <> ''` : sql`${x} is not null`;
  if (f.value === undefined) throw new Bad({ error: 'missing_value', field: f.field });
  const wrong = () => new Bad({ error: 'bad_value', field: f.field, expects: { text: 'text', num: 'a number', day: 'YYYY-MM-DD, YYYY-MM or today', bool: 'true or false' }[field.k] });
  const values = Array.isArray(f.value) ? f.value : [f.value];

  if (field.k === 'bool') {
    const v = values[0] === true || values[0] === 'true' || values[0] === 1 ? true : values[0] === false || values[0] === 'false' || values[0] === 0 ? false : null;
    if (v === null) throw wrong();
    return (op === '!=') === v ? sql`${x} is not true` : sql`${x} is true`;
  }
  if (op === 'in' || (values.length > 1 && op === '=')) {
    if (!values.length) throw wrong();
    return sql`(${sql.join(values.map((v) => condition(d, { field: f.field, op: '=', value: v })), sql` or `)})`;
  }
  const v = values[0];
  if (field.k === 'num') {
    const n = typeof v === 'number' ? v : Number(v);
    if (typeof v === 'boolean' || !Number.isFinite(n) || op === 'contains') throw wrong();
    return sql`${x} ${sql.raw(op === '!=' ? 'is distinct from' : op)} ${n}::numeric`;
  }
  if (field.k === 'day') {
    let t = String(v).trim();
    const cmp = op === 'contains' ? '=' : op;
    if (t === 'today') return sql`${x} ${sql.raw(cmp)} ${sql.raw(TODAY)}`;
    if (/^\d{4}-\d{2}$/.test(t) && realDay(`${t}-01`)) {
      const first = sql`${`${t}-01`}::date`;
      const next = sql`(${first} + interval '1 month')::date`;
      if (cmp === '=') return sql`(${x} >= ${first} and ${x} < ${next})`;
      if (cmp === '!=') return sql`(${x} < ${first} or ${x} >= ${next})`;
      return cmp === '>' ? sql`${x} >= ${next}` : cmp === '<=' ? sql`${x} < ${next}` : sql`${x} ${sql.raw(cmp)} ${first}`;
    }
    t = t.slice(0, 10);
    if (!realDay(t)) throw wrong();
    return sql`${x} ${sql.raw(cmp)} ${t}::date`;
  }
  const t = String(v).trim();
  if (op === 'contains') return sql`${x}::text ilike ${`%${t.replace(/[%_\\]/g, (m) => '\\' + m)}%`}`;
  if (op === '!=') return sql`lower(coalesce(${x}::text, '')) <> lower(${t})`;
  return sql`lower(${x}::text) ${sql.raw(op)} lower(${t})`;
}

type Col = { key: string; expr: SQL; num?: boolean; label: string };

function groupCol(d: Dataset, spec: string, i: number): Col {
  const [name, grain] = spec.split(':');
  const f = fieldOf(d, name);
  const key = `g${i}`;
  if (f.k !== 'day' || !grain) return { key, label: name, expr: sql.raw(`(${f.sql})${f.k === 'day' ? '::text' : ''}`) };
  if (!(GRAINS as readonly string[]).includes(grain)) throw new Bad({ error: 'bad_period', given: grain, allowed: GRAINS });
  if (grain === 'day') return { key, label: name, expr: sql.raw(`(${f.sql})::text`) };
  // weeks start on Sunday, as everywhere in the system
  if (grain === 'week') return { key, label: `${name}:week`, expr: sql.raw(`((${f.sql}) - extract(dow from (${f.sql}))::int)::text`) };
  const fmt = grain === 'month' ? `'YYYY-MM'` : grain === 'quarter' ? `'YYYY-"Q"Q'` : `'YYYY'`;
  return { key, label: `${name}:${grain}`, expr: sql.raw(`to_char((${f.sql})::timestamp, ${fmt})`) };
}

function metricCol(d: Dataset, spec: string, i: number): Col & { cur?: string; blank?: SQL } {
  const [fn, name] = spec.includes(':') ? spec.split(':').map((x) => x.trim()) : [spec.trim(), ''];
  const key = `m${i}`;
  if (!(FNS as readonly string[]).includes(fn)) throw new Bad({ error: 'unknown_metric', given: spec, allowed: ['count', 'count:FIELD', 'percent:FIELD', 'distinct:FIELD', 'sum:FIELD', 'avg:FIELD', 'min:FIELD', 'max:FIELD'] });
  if (fn === 'count' && !name) return { key, label: 'count', num: true, expr: sql`count(*)::int` };
  const f = fieldOf(d, name);
  const x = `(${f.sql})`;
  if (fn === 'count') return { key, label: spec, num: true, expr: sql.raw(f.k === 'bool' ? `(count(*) filter (where ${x}))::int` : `count(${x})::int`) };
  if (fn === 'distinct') return { key, label: spec, num: true, expr: sql.raw(`count(distinct ${x})::int`) };
  if (fn === 'percent') {
    if (f.k !== 'bool') throw new Bad({ error: 'not_yes_no_field', field: name });
    return { key, label: spec, num: true, expr: sql.raw(`round(100.0 * count(*) filter (where ${x}) / nullif(count(${x}), 0), 1)::float8`) };
  }
  if (f.k === 'num') return { key, label: spec, num: true, cur: f.cur, expr: sql.raw(`round((${fn}(${x}))::numeric, 2)::float8`), blank: name.endsWith('_usd') ? sql.raw(`(count(*) filter (where ${x} is null))::int`) : undefined };
  if (f.k === 'day' && (fn === 'min' || fn === 'max')) return { key, label: spec, expr: sql.raw(`${fn}(${x})::text`) };
  throw new Bad({ error: 'not_a_number', field: name });
}

const read = (f: Field) => sql.raw(f.k === 'num' ? `round((${f.sql})::numeric, 2)::float8` : f.k === 'day' ? `(${f.sql})::text` : f.k === 'text' ? `left((${f.sql})::text, 220)` : `(${f.sql})`);

export async function analyse(me: { id: string; role: string }, a: Args): Promise<unknown> {
  const sets = datasetsFor(me.role);
  const d = sets[a.dataset];
  if (!d) return { error: 'unknown_dataset', datasets: Object.keys(sets) };
  try {
    const scope = d.scope?.[me.role as DataRole];
    const conds = [...(scope ? [bind(scope, me.id)] : []), ...(a.filters ?? []).map((f) => condition(d, f))];
    const where = conds.length ? sql`where ${sql.join(conds.map((c) => sql`(${c})`), sql` and `)}` : sql``;
    const from = sql.raw(d.from);
    const limit = Math.min(MAX_ROWS, a.limit ?? 20);
    const dir = sql.raw(`${a.order === 'asc' ? 'asc' : 'desc'} nulls last`);
    const db = await getDb();
    const run = async (q: SQL) => (await db.execute(q)).rows as Record<string, unknown>[];

    const groups = arr(a.group_by), wanted = arr(a.metrics);
    if (!groups.length && !wanted.length) {
      const names = [...new Set(arr(a.columns).length ? arr(a.columns) : d.list)];
      const cols = names.map((n, i) => ({ key: `c${i}`, label: n, expr: read(fieldOf(d, n)) }));
      const sort = a.sort_by && d.fields[a.sort_by] ? a.sort_by : d.sort;
      const link = d.link && d.link.roles.includes(me.role as DataRole) ? sql`, (${sql.raw(d.link.sql)}) as link` : sql``;
      const rows = await run(sql`select ${sql.join(cols.map((c) => sql`${c.expr} as ${sql.raw(c.key)}`), sql`, `)}${link}, (count(*) over ())::int as n from ${from} ${where} order by (${sql.raw(d.fields[sort].sql)}) ${dir} limit ${limit}`);
      const total = Number(rows[0]?.n ?? 0);
      return { dataset: a.dataset, total, shown: rows.length, sorted_by: sort, rows: rows.map((r) => ({ ...Object.fromEntries(cols.map((c) => [c.label, r[c.key]])), ...(r.link ? { link: r.link } : {}) })) };
    }

    const metrics = (wanted.length ? wanted : ['count']).map((m, i) => metricCol(d, m, i));
    // amounts of different currencies are never added together: the currency joins the grouping by itself
    for (const c of new Set(metrics.map((m) => m.cur).filter((c): c is string => !!c))) if (!groups.includes(c)) groups.push(c);
    const gcols = groups.map((g, i) => groupCol(d, g, i));
    const blanks = metrics.flatMap((m) => (m.blank ? [{ key: `${m.key}b`, label: `${m.label} — records left out (no exchange rate or no value)`, expr: m.blank }] : []));
    const cols = [...gcols, ...metrics, ...blanks];
    const sortCol = cols.find((c) => c.label === a.sort_by) ?? (gcols.length === 1 || !a.sort_by ? (gcols.find((g) => /:(week|month|quarter|year)$/.test(g.label)) ?? metrics[0]) : metrics[0]);
    const byTime = gcols.includes(sortCol) && a.order !== 'asc' && !a.sort_by;
    const inner = sql`select ${sql.join(cols.map((c) => sql`${c.expr} as ${sql.raw(c.key)}`), sql`, `)} from ${from} ${where}${gcols.length ? sql` group by ${sql.raw(gcols.map((_, i) => i + 1).join(', '))}` : sql``}`;
    const [rows, [all]] = await Promise.all([
      run(sql`select z.*, (count(*) over ())::int as n from (${inner}) z order by z.${sql.raw(sortCol.key)} ${dir}${gcols.length ? sql.raw(`, ${gcols.map((g) => `z.${g.key}`).join(', ')}`) : sql``} limit ${limit}`),
      run(sql`select count(*)::int as n from ${from} ${where}`),
    ]);
    if (byTime) rows.reverse(); // the latest periods, oldest first, so a trend reads in order
    return {
      dataset: a.dataset, matching_records: Number(all?.n ?? 0), groups: gcols.length ? Number(rows[0]?.n ?? 0) : undefined, shown: rows.length,
      rows: rows.map((r) => Object.fromEntries(cols.filter((c) => !blanks.some((b) => b.key === c.key) || Number(r[c.key]) > 0).map((c) => [c.label, r[c.key]]))),
    };
  } catch (e) {
    if (e instanceof Bad) return e.detail;
    throw e;
  }
}
