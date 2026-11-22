// Services return a typed result instead of throwing for expected failures.
// `code` is a key the UI turns into an Arabic or English message.
export type Ok<T> = { ok: true; value: T };
export type Err = { ok: false; code: string; vars?: Record<string, string | number>; field?: string };
export type Result<T> = Ok<T> | Err;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = (code: string, vars?: Err['vars'], field?: string): Err => ({ ok: false, code, vars, field });
