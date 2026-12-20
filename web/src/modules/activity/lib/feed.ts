import type { UseQueryOptions } from "@/shared/graphql";

// The strip and the home page's list ask the same question with the same variables, so one cached answer
// (and one poll) feeds both. Change them together.
export const feedVariables = { limit: 20 } as const;
export const feedOptions: UseQueryOptions = { poll: 15_000, ttl: "max-age" };
