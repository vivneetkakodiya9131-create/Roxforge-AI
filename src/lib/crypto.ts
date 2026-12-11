import crypto from 'node:crypto';

function getEncryptionKey(): Buffer {
  const envKey = process.env['CREDENTIAL_ENCRYPTION_KEY']?.trim();
  if (envKey && /^[0-9a-fA-F]{64}$/.test(envKey)) {
    return Buffer.from(envKey, 'hex');
  }
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  // Derive a stable server-side key from server-only environment secrets so encrypted
  // credentials remain decryptable across server restarts even without CREDENTIAL_ENCRYPTION_KEY.
  const serverMaterial =
    process.env['SQL_PASSWORD']?.trim() ||
    process.env['GEMINI_API_KEY']?.trim() ||
    process.env['SQL_HOST']?.trim() ||
    'roxforge-local-workspace-secret-v1';

  return crypto
    .createHmac('sha256', 'roxforge-aes256-gcm-v1')
    .update(serverMaterial)
    .digest();
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted credential payload.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
