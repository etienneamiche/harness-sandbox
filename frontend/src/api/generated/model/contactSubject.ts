
export type ContactSubject = typeof ContactSubject[keyof typeof ContactSubject];


export const ContactSubject = {
  Question: 'Question',
  Idea: 'Idea',
  Bug: 'Bug',
} as const;
