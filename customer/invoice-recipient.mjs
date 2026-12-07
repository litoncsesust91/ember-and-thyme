import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const secret = randomBytes(32);
const interval = 15 * 60 * 1000;
export const recipientCodePattern = /^[0-9a-f]{16}$/;

function timeWindow() {
  return Math.floor(Date.now() / interval);
}

function codeFor({ id, version }, window) {
  return createHmac("sha256", secret).update(`${id}:${version}:${window}`).digest().subarray(0, 8);
}

export function recipientCode(account) {
  return codeFor(account, timeWindow()).toString("hex");
}

export function matchesRecipientCode(account, code) {
  const candidate = Buffer.from(code, "hex");
  const window = timeWindow();
  return timingSafeEqual(candidate, codeFor(account, window)) || timingSafeEqual(candidate, codeFor(account, window - 1));
}
