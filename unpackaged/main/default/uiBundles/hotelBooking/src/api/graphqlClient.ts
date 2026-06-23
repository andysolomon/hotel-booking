/**
 * Thin GraphQL client over the Salesforce Data SDK (@salesforce/platform-sdk).
 *
 *  - executeGraphQL          — queries. Cacheable; pass cacheControl 'no-cache'
 *                              to force a network read (used for read-your-writes
 *                              after a mutation).
 *  - executeGraphQLMutation  — mutations. The SDK does NOT read or write its cache
 *                              for mutations, so after a write you MUST re-query
 *                              (no-cache) to see your own change. That is the whole
 *                              read-your-writes lesson.
 */
import { createDataSDK } from '@salesforce/platform-sdk';

// Cache shorthands accepted by the SDK's query() (avoids a type-only import).
type CacheControl = 'no-cache' | 'only-if-cached';

export async function executeGraphQL<TData, TVariables = Record<string, unknown>>(
  query: string,
  variables?: TVariables,
  cacheControl?: CacheControl
): Promise<TData> {
  const data = await createDataSDK();
  const result = await data.graphql!.query<TData, TVariables>({
    query,
    variables,
    cacheControl,
  });

  if (result.errors?.length) {
    throw new Error(`GraphQL Error: ${result.errors.map(e => e.message).join('; ')}`);
  }
  if (result.data == null) {
    throw new Error('GraphQL response data is null');
  }
  return result.data;
}

export async function executeGraphQLMutation<TData, TVariables = Record<string, unknown>>(
  mutation: string,
  variables?: TVariables
): Promise<TData> {
  const data = await createDataSDK();
  // Pass-through: does not touch the cache. Callers re-query (no-cache) for read-your-writes.
  const result = await data.graphql!.mutate<TData, TVariables>({ mutation, variables });

  if (result.errors?.length) {
    throw new Error(`GraphQL Mutation Error: ${result.errors.map(e => e.message).join('; ')}`);
  }
  if (result.data == null) {
    throw new Error('GraphQL mutation response data is null');
  }
  return result.data;
}
