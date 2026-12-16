import type { ContactSubject } from './contactSubject';

export interface SendMessageRequest {
  name: string;
  email: string;
  subject: ContactSubject;
  message: string;
  consent: boolean;
}
