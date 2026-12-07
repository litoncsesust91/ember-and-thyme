import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "../storage.mjs";

const aad = Buffer.from("ember-and-thyme/customer-store/v1");

export async function encryptedCustomerFile(directory, encodedKey) {
  const path = join(directory, "customers.enc");
  if (!encodedKey) {
    try {
      await access(path);
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    throw new Error("Set CUSTOMER_DATA_KEY to open the existing customer store.");
  }
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encodedKey)) {
    throw new Error("CUSTOMER_DATA_KEY must be a base64-encoded 32-byte key.");
  }
  const key = Buffer.from(encodedKey, "base64");
  if (key.toString("base64") !== encodedKey) {
    throw new Error("CUSTOMER_DATA_KEY must be a base64-encoded 32-byte key.");
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });

  return {
    async read() {
      let raw;
      try {
        raw = await readFile(path, "utf8");
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
      try {
        const { version, nonce, tag, ciphertext } = JSON.parse(raw);
        if (version !== 1 || !/^[a-f0-9]{24}$/.test(nonce) || !/^[a-f0-9]{32}$/.test(tag)) throw new Error();
        const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(nonce, "hex"), { authTagLength: 16 });
        decipher.setAAD(aad);
        decipher.setAuthTag(Buffer.from(tag, "hex"));
        const plaintext = Buffer.concat([decipher.update(ciphertext, "base64"), decipher.final()]);
        return JSON.parse(plaintext.toString("utf8"));
      } catch {
        throw new Error("Cannot decrypt the customer store. Check CUSTOMER_DATA_KEY and restore a valid backup if needed.");
      }
    },
    async write(data) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
      cipher.setAAD(aad);
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
      await atomicWrite(path, JSON.stringify({
        version: 1, nonce: nonce.toString("hex"), tag: cipher.getAuthTag().toString("hex"), ciphertext: ciphertext.toString("base64"),
      }));
    },
  };
}
