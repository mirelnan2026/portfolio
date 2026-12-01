import "server-only";
import { Redis } from "@upstash/redis";
import { readRateLimitEnv } from "./env";

// One client per instance, created on the first request (the build never reads these variables). Shared by the rate
// limits and the chat's counters: one Upstash database, one token.
let redis: Redis | undefined;

export function upstashRedis(): Redis {
  if (!redis) {
    const env = readRateLimitEnv(process.env);
    redis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });
  }
  return redis;
}
