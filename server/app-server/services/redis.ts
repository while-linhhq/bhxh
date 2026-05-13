import Redis from 'ioredis';

import { env } from '../config/env.js';

const globalForRedis = globalThis as unknown as {
  redis: Redis;
  redisSub: Redis;
};

export const redis: Redis =
  globalForRedis.redis ??
  new Redis(env.redisUrl, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
    enableReadyCheck: true,
  });

// Dedicated subscriber connection — cannot run other commands while in subscribe mode
export const redisSub: Redis =
  globalForRedis.redisSub ??
  new Redis(env.redisUrl, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

if (env.nodeEnv !== 'production') {
  globalForRedis.redis = redis;
  globalForRedis.redisSub = redisSub;
}
