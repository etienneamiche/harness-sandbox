import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Checkbox,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from '@marblestudio/ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSendContactMessage } from '../contact.queries';
import { type ContactValues, contactSchema, type Subject, subjects } from '../contact.schema';

/** An example form: react-hook-form, its rules in contact.schema.ts, its texts translated. It sends
    the message to the API: its validation errors go to their fields, a refusal or a failure to a
    notification. */
export function ContactForm({ subject }: { subject?: Subject | undefined }) {
  const { t } = useTranslation('contact');
  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema(t)),
    defaultValues: { name: '', email: '', subject, message: '' },
  });
  const send = useSendContactMessage();

  return (
    <section className="grid max-w-xl gap-6">
      <h1 className="font-semibold text-3xl">{t('title')}</h1>
      <Form {...form}>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={form.handleSubmit(async (values) => {
            try {
              const outcome = await send.mutateAsync(values);
              if (outcome.kind === 'sent') {
                toast.success(t('sent'));
                form.reset({ name: '', email: '', subject, message: '' });
              } else if (outcome.kind === 'invalid') {
                for (const { field, message } of outcome.errors) form.setError(field, { message });
                for (const message of outcome.others) toast.error(message);
              } else if (outcome.kind === 'refused') {
                toast.error(outcome.reason ?? t('refused'));
              }
            } catch {
              toast.error(t('sendFailed'));
            }
          })}
        >
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('name')}</FormLabel>
                <FormControl>
                  <Input autoComplete="name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('email')}</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="email" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="subject"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('subject')}</FormLabel>
                <Select onValueChange={field.onChange} value={field.value ?? ''}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t('subjectPlaceholder')} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {subjects.map((value) => (
                      <SelectItem key={value} value={value}>
                        {t(`subjects.${value}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="message"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('message')}</FormLabel>
                <FormControl>
                  <Textarea rows={5} {...field} />
                </FormControl>
                <FormDescription>{t('messageHelp')}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="consent"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center gap-3">
                  <FormControl>
                    <Checkbox checked={field.value === true} onCheckedChange={field.onChange} />
                  </FormControl>
                  <FormLabel>{t('consent')}</FormLabel>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" className="w-fit" disabled={send.isPending}>
            {t('submit')}
          </Button>
        </form>
      </Form>
    </section>
  );
}
