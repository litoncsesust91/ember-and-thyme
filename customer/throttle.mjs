import { RequestError } from "../storage.mjs";

const windowMs = 10 * 60 * 1000;
const maxEntries = 8192;

export function customerThrottle() {
  const attempts = new Map();
  let nextCleanup = 0;
  let active = 0;

  return {
    check(key, limit) {
      const now = Date.now();
      if (now >= nextCleanup) {
        for (const [id, entry] of attempts) {
          if (entry.until <= now) attempts.delete(id);
        }
        nextCleanup = now + 60 * 1000;
      }
      const prior = attempts.get(key);
      const entry = prior?.until > now ? prior : { count: 0, until: now + windowMs };
      if (entry.count >= limit || (!prior && attempts.size >= maxEntries)) {
        throw new RequestError(429, "Too many requests. Try again in a few minutes.");
      }
      entry.count++;
      attempts.set(key, entry);
    },
    async authenticate(work) {
      if (active >= 4) throw new RequestError(429, "Sign-in is busy. Try again shortly.");
      active++;
      try {
        return await work();
      } finally {
        active--;
      }
    },
  };
}
