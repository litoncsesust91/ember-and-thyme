import { randomBytes } from "node:crypto";
import { RequestError } from "../storage.mjs";

const sessionAge = 8 * 60 * 60;
const capacity = 2048;

export function customerSessions(store, secure) {
  const sessions = new Map();
  const name = secure ? "__Host-ember_customer" : "ember_customer";
  const path = secure ? "/" : "/api/customer";
  const tokenPattern = new RegExp(`(?:^|;\\s*)${name}=([0-9a-f]{64})(?:;|$)`);

  function token(req) {
    return tokenPattern.exec(req.headers.cookie || "")?.[1];
  }

  function cookie(value, age) {
    return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? "; Secure" : ""}`;
  }

  function get(req) {
    const id = token(req);
    const session = sessions.get(id);
    if (!session || session.until <= Date.now() || !store.accountForSession(session)) {
      sessions.delete(id);
      return;
    }
    return session;
  }

  return {
    get,
    require(req) {
      const session = get(req);
      if (!session) throw new RequestError(401, "Sign in again to continue.");
      return store.accountForSession(session);
    },
    start(req, { id, version }) {
      const now = Date.now();
      for (const [key, session] of sessions) {
        if (session.until <= now) sessions.delete(key);
      }
      sessions.delete(token(req));
      if (sessions.size >= capacity) throw new RequestError(503, "Sign-in is busy. Try again shortly.");
      const key = randomBytes(32).toString("hex");
      sessions.set(key, { id, version, until: now + sessionAge * 1000 });
      return cookie(key, sessionAge);
    },
    end(req) {
      sessions.delete(token(req));
      return cookie("", 0);
    },
  };
}
