import 'server-only';
import { cache } from 'react';
import { opsRepo } from './ops-repo';

/**
 * Orders whose goods are incomplete at the China warehouse: received fewer cartons / items than the order lists,
 * or nothing received 7 days after the order was accepted. Cached per request (dashboard card + sidebar badge).
 */
export const incompleteGoodsCount = cache(async (): Promise<number> => opsRepo.incompleteCount());
