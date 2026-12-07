import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { atomicWrite, RequestError } from "./storage.mjs";

const deriveKey = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const permissions = {
  admin: { editWebsite: true, editMenu: true, manageTeam: true },
  manager: { editWebsite: true, editMenu: true, manageTeam: false },
  supervisor: { editWebsite: false, editMenu: true, manageTeam: false },
  staff: { editWebsite: false, editMenu: false, manageTeam: false },
};
const dummySecret = { salt: randomBytes(16).toString("hex"), key: randomBytes(64).toString("hex") };
const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function normalizeUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validateRole(role) {
  if (typeof role !== "string" || !Object.hasOwn(permissions, role)) throw new RequestError(400, "Choose a valid role.");
}

function isLoginPassword(password) {
  return typeof password === "string" && password.length > 0 && password.length <= 512;
}

async function passwordSecret(password) {
  if (!isLoginPassword(password) || password.length < 12) throw new RequestError(400, "Use a password between 12 and 512 characters.");
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64, scryptOptions);
  return { salt: salt.toString("hex"), key: key.toString("hex") };
}

async function passwordMatches(password, secret) {
  const key = await deriveKey(password, Buffer.from(secret.salt, "hex"), 64, scryptOptions);
  return timingSafeEqual(key, Buffer.from(secret.key, "hex"));
}

async function newAccount(username, role, password) {
  return {
    id: randomUUID(),
    username,
    role,
    active: true,
    version: randomUUID(),
    secret: await passwordSecret(password),
  };
}

export function accountProfile({ id, username, role }) {
  return { id, username, role, permissions: permissions[role] };
}

function teamProfile({ id, username, role, active, version }) {
  return { id, username, role, active, version };
}

function activeAdmin(account) {
  return account.active && account.role === "admin";
}

function validateFile(accounts) {
  if (!Array.isArray(accounts) || !accounts.every((account) => account
      && uuidPattern.test(account.id) && usernamePattern.test(account.username)
      && Object.hasOwn(permissions, account.role) && typeof account.active === "boolean"
      && uuidPattern.test(account.version) && /^[0-9a-f]{32}$/.test(account.secret?.salt)
      && /^[0-9a-f]{128}$/.test(account.secret?.key))
      || new Set(accounts.map(({ id }) => id)).size !== accounts.length
      || new Set(accounts.map(({ username }) => username)).size !== accounts.length
      || !accounts.some(activeAdmin)) {
    throw new Error("Invalid account data. Restore a valid accounts.json from backup.");
  }
}

export async function openAccountStore(directory, { initialPassword, allowTemporaryPassword }) {
  const path = join(directory, "accounts.json");
  await mkdir(directory, { recursive: true });
  let accounts;
  let temporaryPassword;
  try {
    accounts = JSON.parse(await readFile(path, "utf8"));
    validateFile(accounts);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (!initialPassword && !allowTemporaryPassword) {
      throw new Error("Set ADMIN_PASSWORD before starting a new account store.");
    }
    if (!initialPassword) temporaryPassword = randomBytes(18).toString("base64url");
    accounts = [await newAccount("admin", "admin", initialPassword ?? temporaryPassword)];
    await persist(accounts);
  }

  let writes = Promise.resolve();

  function persist(next) {
    return atomicWrite(path, `${JSON.stringify(next, null, 2)}\n`);
  }

  function accountForSession(session) {
    return accounts.find((account) => account.id === session?.id && account.active && account.version === session.version);
  }

  function requireAccount(session) {
    const account = accountForSession(session);
    if (!account) throw new RequestError(401, "Sign in again to continue.");
    return account;
  }

  function requireAdmin(session) {
    if (requireAccount(session).role !== "admin") throw new RequestError(403, "Only admins can manage team accounts.");
  }

  function save(change) {
    const write = writes.then(async () => {
      const { next, updated } = await change();
      await persist(next);
      accounts = next;
      return teamProfile(updated);
    });
    writes = write.catch(() => {});
    return write;
  }

  return {
    temporaryPassword,
    async authenticate(username, password) {
      if (!isLoginPassword(password)) return;
      const account = accounts.find((candidate) => candidate.username === normalizeUsername(username));
      const valid = await passwordMatches(password, account?.secret ?? dummySecret);
      if (valid && account) return accountForSession(account);
    },
    accountForSession,
    list(session) {
      requireAdmin(session);
      return accounts.map(teamProfile);
    },
    create(session, input) {
      return save(async () => {
        requireAdmin(session);
        const username = normalizeUsername(input?.username);
        if (!usernamePattern.test(username)) throw new RequestError(400, "Use 3–32 letters, numbers, dots, hyphens, or underscores for the username.");
        validateRole(input?.role);
        if (accounts.some((account) => account.username === username)) throw new RequestError(409, "That username is already in use.");
        if (accounts.length >= 100) throw new RequestError(400, "The team can hold up to 100 accounts.");
        const updated = await newAccount(username, input.role, input.password);
        return { next: [...accounts, updated], updated };
      });
    },
    update(session, id, input) {
      return save(async () => {
        requireAdmin(session);
        const prior = accounts.find((account) => account.id === id);
        if (!prior) throw new RequestError(404, "Account not found.");
        if (typeof input?.active !== "boolean") throw new RequestError(400, "Choose whether this account is active.");
        validateRole(input.role);
        if (input.version !== prior.version) throw new RequestError(409, "This account was changed. Reload the team list and try again.");
        const { active, role, password } = input;
        const changed = active !== prior.active || role !== prior.role || password !== undefined;
        const updated = {
          ...prior, active, role,
          version: changed ? randomUUID() : prior.version,
          secret: password === undefined ? prior.secret : await passwordSecret(password),
        };
        const next = accounts.map((account) => account.id === id ? updated : account);
        if (!next.some(activeAdmin)) throw new RequestError(409, "Keep at least one active admin account.");
        return { next, updated };
      });
    },
    changePassword(session, input) {
      return save(async () => {
        const account = requireAccount(session);
        if (!isLoginPassword(input?.currentPassword) || !await passwordMatches(input.currentPassword, account.secret)) {
          throw new RequestError(400, "The current password is incorrect.");
        }
        const secret = await passwordSecret(input.password);
        const updated = { ...account, version: randomUUID(), secret };
        return { next: accounts.map((item) => item.id === account.id ? updated : item), updated };
      });
    },
  };
}
