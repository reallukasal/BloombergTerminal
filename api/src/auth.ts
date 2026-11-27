import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import type { User } from "./types.js";

const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters");
  return value;
};
const b64 = (value: string | Buffer) => Buffer.from(value).toString("base64url");
const sign = (value: string) => crypto.createHmac("sha256", secret()).update(value).digest("base64url");

export function issueSession(user: User): string {
  const payload = b64(JSON.stringify({ sub: user.id, login: user.login, name: user.name, avatarUrl: user.avatarUrl, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 }));
  return `${payload}.${sign(payload)}`;
}

export function readSession(token: string): User | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (parsed.exp <= Date.now() / 1000 || typeof parsed.sub !== "string" || typeof parsed.login !== "string") return null;
    return { id: parsed.sub, login: parsed.login, name: parsed.name, avatarUrl: parsed.avatarUrl };
  } catch { return null; }
}

export function isAllowlisted(login: string): boolean {
  const owners = (process.env.GITHUB_OWNER_ALLOWLIST ?? "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return owners.includes(login.toLowerCase());
}

declare global { namespace Express { interface Request { user?: User } } }
export function requireSession(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const user = match ? readSession(match[1]) : null;
  if (!user) return res.status(401).json({ error: "Authentication required" });
  if (!isAllowlisted(user.login)) return res.status(403).json({ error: "Account is not authorized" });
  req.user = user;
  next();
}

export function cookieValue(req: Request, name: string): string | undefined {
  const raw = req.header("cookie") ?? "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : undefined;
}

export function oauthStateCookie(res: Response, value: string) {
  res.cookie("oauth_state", value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 10 * 60 * 1000, path: "/api/auth" });
}
