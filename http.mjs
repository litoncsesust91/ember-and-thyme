import { RequestError } from "./storage.mjs";

export function send(res, status, body, headers = {}) {
  res.writeHead(status, { "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}

export function json(res, status, body, headers = {}) {
  send(res, status, JSON.stringify(body), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
}

export async function readBody(req, limit) {
  if (Number(req.headers["content-length"]) > limit) {
    req.resume();
    throw new RequestError(413, "Request is too large.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new RequestError(413, "Request is too large.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function contentType(req) {
  return req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
}

export async function readJson(req, limit = 2 * 1024 * 1024) {
  if (contentType(req) !== "application/json") throw new RequestError(415, "Send a JSON request.");
  const body = await readBody(req, limit);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new RequestError(400, "Invalid JSON.");
  }
}

export function requireSameOrigin(req, secure, siteUrl) {
  const host = req.headers.host ?? "";
  const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host);
  const origin = secure ? siteUrl.origin : `http://${host}`;
  if ((!secure && !loopback) || req.headers.origin !== origin) {
    throw new RequestError(403, "Submit changes from the website.");
  }
}
