import { z } from 'zod';
import { isCountry } from '@/lib/world';

export const channelSchema = z.enum(['whatsapp', 'email']);

export const password = z.string().min(8, 'passwordShort').max(128, 'passwordLong');

/** Mobile number or email + password. */
export const signInSchema = z.object({
  identifier: z.string().trim().min(5).max(120),
  password: z.string().min(1).max(128),
});

/** Forgotten password, or an account that has none yet: a code to the customer's WhatsApp or email. */
export const resetSchema = z.object({
  identifier: z.string().trim().min(5).max(120),
  channel: channelSchema,
});

export const newPasswordSchema = z.object({ code: z.string().regex(/^\d{6}$/), password });

export const signUpSchema = z.object({
  fullName: z.string().trim().min(3, 'name').max(120, 'name'),
  country: z.string().trim().toUpperCase().refine(isCountry, 'country'),
  phone: z.string().trim().min(6, 'phone').max(20, 'phone'),
  email: z.string().trim().toLowerCase().email('emailBad').max(160),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  password,
  channel: channelSchema,
});

export const verifySchema = z.object({ code: z.string().regex(/^\d{6}$/) });

export type SignUpInput = z.infer<typeof signUpSchema>;
