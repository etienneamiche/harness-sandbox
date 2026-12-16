import type { TFunction } from 'i18next';
import { z } from 'zod';

export const subjects = ['question', 'idea', 'bug'] as const;
export type Subject = (typeof subjects)[number];

/** The contact form's rules, their messages translated. */
export function contactSchema(t: TFunction<'contact'>) {
  return z.object({
    name: z.string().trim().min(2, t('errors.name')),
    email: z.email(t('errors.email')),
    subject: z.enum(subjects, { error: t('errors.subject') }),
    message: z.string().trim().min(10, t('errors.message')),
    consent: z.literal(true, { error: t('errors.consent') }),
  });
}

export type ContactValues = z.input<ReturnType<typeof contactSchema>>;
