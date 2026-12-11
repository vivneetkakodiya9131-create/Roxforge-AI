import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformSettings } from '../db/schema.ts';

function getSigningSecret(): Buffer {
  const envKey = process.env['CREDENTIAL_ENCRYPTION_KEY']?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(`superadmin:${envKey}`).digest();
  }
  const serverMaterial =
    process.env['SQL_PASSWORD']?.trim() ||
    process.env['GEMINI_API_KEY']?.trim() ||
    process.env['SQL_HOST']?.trim() ||
    'roxforge-superadmin-local-v1';
  return crypto
    .createHmac('sha256', 'roxforge-superadmin-hmac-v1')
    .update(serverMaterial)
    .digest();
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasscodeHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function getSuperAdminCredentialStatus(): Promise<{
  configured: boolean;
  source: 'env' | 'claimed' | 'unset';
  storedHash?: string;
}> {
  const envPass = process.env['SUPER_ADMIN_PASSCODE']?.trim();
  if (envPass) {
    return { configured: true, source: 'env' };
  }
  const rows = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, 'super_admin_credential'))
    .limit(1);
  const storedHash = rows[0]?.valueJson?.['passcodeHash'];
  if (typeof storedHash === 'string' && storedHash.includes(':')) {
    return { configured: true, source: 'claimed', storedHash };
  }
  return { configured: false, source: 'unset' };
}

export function issueSuperAdminBearerToken(email: string): string {
  const payload = {
    role: 'super_admin',
    email,
    exp: Date.now() + 2 * 60 * 60 * 1000, // 2 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySuperAdminBearerToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'super_admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireSuperAdminBearer(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Super Admin authentication token required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!verifySuperAdminBearerToken(token)) {
    res.status(403).json({ error: 'Invalid or expired Super Admin session.' });
    return;
  }
  next();
}
