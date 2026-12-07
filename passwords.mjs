import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { RequestError } from "./storage.mjs";

const deriveKey = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const dummySecret = { salt: randomBytes(16).toString("hex"), key: randomBytes(64).toString("hex") };

export function isLoginPassword(password) {
  return typeof password === "string" && password.length > 0 && password.length <= 512;
}

export async function passwordSecret(password) {
  if (!isLoginPassword(password) || password.length < 12) {
    throw new RequestError(400, "Use a password between 12 and 512 characters.");
  }
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64, options);
  return { salt: salt.toString("hex"), key: key.toString("hex") };
}

export async function passwordMatches(password, secret) {
  const key = await deriveKey(password, Buffer.from(secret.salt, "hex"), 64, options);
  return timingSafeEqual(key, Buffer.from(secret.key, "hex"));
}
