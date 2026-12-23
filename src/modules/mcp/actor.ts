import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Staff } from '@/modules/staff/session';

// The authenticated identity is scoped to this invocation, never taken from form data.
export const actionActor = new AsyncLocalStorage<Staff>();
