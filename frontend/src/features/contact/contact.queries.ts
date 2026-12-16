import { useMutation } from '@tanstack/react-query';
import { sendMessage } from '@/api/generated';
import { ContactSubject } from '@/api/generated/model';
import type { ContactValues, Subject } from './contact.schema';

const apiSubjects: Record<Subject, ContactSubject> = {
  question: ContactSubject.Question,
  idea: ContactSubject.Idea,
  bug: ContactSubject.Bug,
};

type Field = keyof ContactValues;

/** A field the API refused, with its first message. */
export type FieldError = { field: Field; message: string };

/** The outcome of a send, each expected case with what the user needs to see:
    - sent;
    - invalid: the validation of the API refused fields, and maybe gave messages tied to no field;
    - refused: a rule of the API refused the message (422), with its reason when it gives one, or
      the user no longer has the permission (403);
    - signedOut: the session expired (401). The banner of AuthProvider says so. */
export type SendOutcome =
  | { kind: 'sent' }
  | { kind: 'invalid'; errors: FieldError[]; others: string[] }
  | { kind: 'refused'; reason: string | undefined }
  | { kind: 'signedOut' };

const fields: readonly Field[] = ['name', 'email', 'subject', 'message', 'consent'];

/** The first message of each key of the API's errors: on its field ("Name" on the API is "name"
    here), or apart when no field of the form matches the key. */
function invalid(errors: Record<string, string[]> | undefined): SendOutcome & { kind: 'invalid' } {
  const outcome: SendOutcome & { kind: 'invalid' } = { kind: 'invalid', errors: [], others: [] };
  for (const [key, messages] of Object.entries(errors ?? {})) {
    const message = messages[0];
    if (!message) continue;
    const field = fields.find((name) => name.toLowerCase() === key.toLowerCase());
    if (field) outcome.errors.push({ field, message });
    else outcome.others.push(message);
  }
  return outcome;
}

/** Sends a contact message to the API. The expected answers are outcomes; anything else (network,
    server error, a validation problem with no message) is an error of the mutation. */
export function useSendContactMessage() {
  return useMutation({
    mutationFn: async (values: ContactValues): Promise<SendOutcome> => {
      const response = await sendMessage({
        name: values.name,
        email: values.email,
        subject: apiSubjects[values.subject],
        message: values.message,
        consent: values.consent,
      });
      switch (response.status) {
        case 200:
          return { kind: 'sent' };
        case 400: {
          const outcome = invalid(response.data.errors);
          if (outcome.errors.length > 0 || outcome.others.length > 0) return outcome;
          break;
        }
        case 401:
          return { kind: 'signedOut' };
        case 403:
          return { kind: 'refused', reason: undefined };
        case 422:
          return { kind: 'refused', reason: response.data.title ?? undefined };
      }
      throw new Error(`the API answered ${response.status}`);
    },
  });
}
