import {
  useMutation
} from '@tanstack/react-query';
import type {
  MutationFunction,
  QueryClient,
  UseMutationOptions,
  UseMutationResult
} from '@tanstack/react-query';

import type {
  HttpValidationProblemDetails,
  ProblemDetails,
  SendMessageRequest,
  SendMessageResponse
} from '../model';

import { apiFetch } from '../../../app/auth/apiFetch';


type SecondParameter<T extends (...args: never) => unknown> = Parameters<T>[1];


const getHeaders = (...sources: (RequestInit['headers'] | Record<string, string | number | boolean | bigint | readonly string[] | undefined>)[]) => {
  const seen = new Set<string>();
  const layers: [string, string | readonly string[]][][] = [];
  for (const source of sources.reverse()) {
    if (!source) continue;
    const entries = source instanceof Headers
      ? source.entries()
      : Symbol.iterator in source
        ? Array.from(source as Iterable<Iterable<string>>, (entry) => Array.from(entry) as [string, string])
        : Object.entries<string | number | boolean | bigint | readonly string[] | undefined>(source);
    const layer: [string, string | readonly string[]][] = [];
    for (const [name, value] of entries) {
      if (value !== undefined && !seen.has(name.toLowerCase())) layer.push([name, typeof value === 'object' ? value : String(value)]);
    }
    for (const [name] of layer) seen.add(name.toLowerCase());
    layers.push(layer);
  }
  return Object.fromEntries(layers.reverse().flat()) as Extract<RequestInit['headers'], Record<string, unknown>>;
};


export type sendMessageResponse200 = {
  data: SendMessageResponse
  status: 200
}

export type sendMessageResponse400 = {
  data: HttpValidationProblemDetails
  status: 400
}

export type sendMessageResponse401 = {
  data: ProblemDetails
  status: 401
}

export type sendMessageResponse403 = {
  data: ProblemDetails
  status: 403
}

export type sendMessageResponse422 = {
  data: ProblemDetails
  status: 422
}

export type sendMessageResponseSuccess = (sendMessageResponse200) & {
  headers: Headers;
};
export type sendMessageResponseError = (sendMessageResponse400 | sendMessageResponse401 | sendMessageResponse403 | sendMessageResponse422) & {
  headers: Headers;
};

export type sendMessageResponse = (sendMessageResponseSuccess | sendMessageResponseError)

export const getSendMessageUrl = () => {




  return `/api/contact/messages`
}

/**
 * @summary Envoie un message de contact
 */
export const sendMessage = async (sendMessageRequest: SendMessageRequest, options?: Parameters<typeof apiFetch>[1]): Promise<sendMessageResponse> => {

  return apiFetch<sendMessageResponse>(getSendMessageUrl(),
  {
    ...options,
    method: 'POST',
    headers: getHeaders({ 'Content-Type': 'application/json' }, options?.headers),
    body: JSON.stringify(sendMessageRequest)
  }
);}





export const getSendMessageMutationKey = () => ['sendMessage'] as const;

export const getSendMessageMutationOptions = <TError = HttpValidationProblemDetails | ProblemDetails,
    TContext = unknown>(options?: { mutation?:UseMutationOptions<Awaited<ReturnType<typeof sendMessage>>, TError,SendMessageMutationVariables, TContext>, request?: SecondParameter<typeof apiFetch>}
): UseMutationOptions<Awaited<ReturnType<typeof sendMessage>>, TError,SendMessageMutationVariables, TContext> => {

const mutationKey = getSendMessageMutationKey();
const {mutation: mutationOptions, request: requestOptions} = options ?
      options.mutation && 'mutationKey' in options.mutation && options.mutation.mutationKey ?
      options
      : {...options, mutation: {...options.mutation, mutationKey}}
      : {mutation: { mutationKey, }, request: undefined};




      const mutationFn: MutationFunction<Awaited<ReturnType<typeof sendMessage>>, SendMessageMutationVariables> = (props) => {
          const {data} = props ?? {};

          return  sendMessage(data,requestOptions)
        }






  return  { mutationFn, ...mutationOptions }}

    export type SendMessageMutationResult = NonNullable<Awaited<ReturnType<typeof sendMessage>>>
    export type SendMessageMutationBody = SendMessageRequest
    export type SendMessageMutationError = HttpValidationProblemDetails | ProblemDetails
    export type SendMessageMutationVariables = {data: SendMessageRequest}

    /** @summary Envoie un message de contact */
export const useSendMessage = <TError = HttpValidationProblemDetails | ProblemDetails,
    TContext = unknown>(options?: { mutation?:UseMutationOptions<Awaited<ReturnType<typeof sendMessage>>, TError,SendMessageMutationVariables, TContext>, request?: SecondParameter<typeof apiFetch>}
 , queryClient?: QueryClient): UseMutationResult<
        Awaited<ReturnType<typeof sendMessage>>,
        TError,
        SendMessageMutationVariables,
        TContext
      > => {
      return useMutation(getSendMessageMutationOptions(options), queryClient);
    }
