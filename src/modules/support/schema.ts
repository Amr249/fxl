import { z } from 'zod';

export const TICKET_STATUSES = ['open', 'answered', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_CATEGORIES = ['order', 'shipment', 'billing', 'account', 'other'] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

const fileIds = z.array(z.string().uuid()).max(10).default([]);

export const newTicketSchema = z.object({
  subject: z.string().trim().min(3, 'subject').max(160, 'subject'),
  category: z.enum(TICKET_CATEGORIES, { message: 'category' }),
  orderId: z.string().uuid('order').optional(),
  body: z.string().trim().min(5, 'message').max(5000, 'message'),
  files: fileIds,
});
export type NewTicketInput = z.infer<typeof newTicketSchema>;

export const replySchema = z.object({
  ticketId: z.string().uuid('notFound'),
  body: z.string().trim().max(5000, 'body').default(''),
  files: fileIds,
}).refine((v) => v.body.length > 0 || v.files.length > 0, { message: 'body', path: ['body'] });
export type ReplyInput = z.infer<typeof replySchema>;

export const staffReplySchema = z.object({
  ticketId: z.string().uuid('notFound'),
  body: z.string().trim().max(5000, 'body').default(''),
  files: fileIds,
  after: z.enum(['answered', 'resolved', 'closed']).default('answered'),
}).refine((v) => v.body.length > 0 || v.files.length > 0, { message: 'body', path: ['body'] });
export type StaffReplyInput = z.infer<typeof staffReplySchema>;
