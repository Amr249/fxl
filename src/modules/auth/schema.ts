import { z } from 'zod';

export const channelSchema = z.enum(['whatsapp', 'email']);

export const signInSchema = z.object({
  identifier: z.string().trim().min(5).max(120),
  channel: channelSchema,
});

export const signUpSchema = z.object({
  fullName: z.string().trim().min(3, 'name').max(120, 'name'),
  country: z.enum(['SA', 'SD', 'AE', 'KW', 'OM', 'CN']),
  phone: z.string().trim().min(6, 'phone').max(20, 'phone'),
  email: z.string().trim().toLowerCase().email('emailBad').max(160),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  channel: channelSchema,
});

export const verifySchema = z.object({ code: z.string().regex(/^\d{6}$/) });

export type SignUpInput = z.infer<typeof signUpSchema>;
