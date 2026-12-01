import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db, audit, transaction } from './db.js';
import { config } from './config.js';
import { assert, AppError } from './errors.js';
import { hasPermission } from '../../shared/domain.js';
export type Actor = {
  id: string;
  name: string;
  email: string;
  roleId: string;
  permissions: string[];
  sessionId: string;
  csrfToken: string;
};
declare module 'express-serve-static-core' {
  interface Request {
    actor?: Actor;
  }
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const cookieOptions = {
  httpOnly: true,
  secure: config.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api',
};
function accessCookie(res: Response, userId: string, sessionId: string) {
  res.cookie(
    'df_access',
    jwt.sign({ sub: userId, sid: sessionId }, config.JWT_SECRET, {
      expiresIn: '15m',
      issuer: 'dineflow',
      audience: 'staff',
    }),
    { ...cookieOptions, path: '/', maxAge: 15 * 60 * 1000 },
  );
}
export async function resolveActor(token: string | undefined): Promise<Actor | undefined> {
  if (!token) return;
  try {
    const p = jwt.verify(token, config.JWT_SECRET, {
      issuer: 'dineflow',
      audience: 'staff',
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    const session = await db.session.findUnique({
      where: { id: p.sid },
      include: { user: { include: { role: { include: { permissions: true } } } } },
    });
    if (
      !session ||
      session.expiresAt < new Date() ||
      !session.user.active ||
      session.userId !== p.sub
    )
      return;
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      roleId: session.user.roleId,
      permissions: session.user.role.permissions.map((x) => x.permissionId),
      sessionId: session.id,
      csrfToken: session.csrfToken,
    };
  } catch {
    return;
  }
}
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  req.actor = await resolveActor(req.cookies.df_access);
  next();
}
export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.actor) return next(new AppError(401, 'Please sign in.', 'UNAUTHENTICATED'));
    if (!hasPermission(req.actor.permissions, permission))
      return next(new AppError(403, 'Your role cannot perform this action.', 'FORBIDDEN'));
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.headers['x-csrf-token'] !== req.actor.csrfToken
    )
      return next(new AppError(403, 'Session verification failed. Refresh and retry.', 'CSRF'));
    next();
  };
}
export async function login(req: Request, res: Response) {
  const body = z
    .object({ email: z.string().email().max(200), password: z.string().min(1).max(128) })
    .parse(req.body);
  const user = await db.user.findUnique({ where: { email: body.email.toLowerCase() } });
  const valid = await bcrypt.compare(
    body.password,
    user?.passwordHash ?? '$2b$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
  );
  assert(user && user.active && valid, 'Incorrect email or password.', 401);
  const refresh = randomBytes(48).toString('hex');
  const session = await db.session.create({
    data: {
      userId: user.id,
      refreshHash: digest(refresh),
      csrfToken: randomBytes(24).toString('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  });
  accessCookie(res, user.id, session.id);
  res.cookie('df_refresh', refresh, { ...cookieOptions, maxAge: 7 * 86400000 });
  await transaction((tx) => audit(tx, user.id, 'LOGIN', 'user', user.id));
  res.json({
    data: {
      ...(await resolveActor(
        jwt.sign({ sub: user.id, sid: session.id }, config.JWT_SECRET, {
          expiresIn: '15m',
          issuer: 'dineflow',
          audience: 'staff',
        }),
      )),
    },
  });
}
export async function refresh(req: Request, res: Response) {
  const old = typeof req.cookies.df_refresh === 'string' ? digest(req.cookies.df_refresh) : '';
  const next = randomBytes(48).toString('hex');
  const session = await transaction(async (tx) => {
    const s = await tx.session.findUnique({ where: { refreshHash: old }, include: { user: true } });
    assert(s && s.user.active && s.expiresAt > new Date(), 'Session expired.', 401);
    return tx.session.update({ where: { id: s.id }, data: { refreshHash: digest(next) } });
  });
  accessCookie(res, session.userId, session.id);
  res.cookie('df_refresh', next, {
    ...cookieOptions,
    maxAge: session.expiresAt.getTime() - Date.now(),
  });
  res.json({ data: { refreshed: true } });
}
export async function logout(req: Request, res: Response) {
  if (req.actor) await db.session.deleteMany({ where: { id: req.actor.sessionId } });
  res.clearCookie('df_access', { ...cookieOptions, path: '/' });
  res.clearCookie('df_refresh', cookieOptions);
  res.json({ data: { loggedOut: true } });
}
