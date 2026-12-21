/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { getAdminAuth } from '../lib/firebase-admin.ts';
import { cleanEnvValue } from '../utils/envSecurity.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  isAdminTokenAuth?: boolean;
}

function matchesServerAdminToken(bearerToken: string): boolean {
  const configured = cleanEnvValue(process.env.NEWSPULSE_ADMIN_TOKEN);
  if (!configured || !bearerToken) return false;
  const a = Buffer.from(bearerToken, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return res.status(503).json({
      ok: false,
      error: 'Authentication is not configured on this server.',
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Unauthorized: Empty token' });
  }
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid token' });
  }
};

/**
 * Protects critical mutating routes using either a verified Firebase ID token
 * or a configured server-side NEWSPULSE_ADMIN_TOKEN (compared in constant time).
 */
export const requireAuthOrAdminToken = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

  if (bearerToken && matchesServerAdminToken(bearerToken)) {
    req.isAdminTokenAuth = true;
    return next();
  }

  const adminAuth = getAdminAuth();
  const hasAdminToken = Boolean(cleanEnvValue(process.env.NEWSPULSE_ADMIN_TOKEN));
  if (!adminAuth && !hasAdminToken) {
    return res.status(503).json({
      ok: false,
      error:
        'Sign in or configure server authentication (FIREBASE_PROJECT_ID or NEWSPULSE_ADMIN_TOKEN) to modify news entries.',
    });
  }

  if (!bearerToken) {
    return res.status(401).json({
      ok: false,
      error: 'Unauthorized: Sign in required to modify news entries.',
    });
  }

  if (!adminAuth) {
    return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid credentials.' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(bearerToken);
    req.user = decodedToken;
    return next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid token' });
  }
};
