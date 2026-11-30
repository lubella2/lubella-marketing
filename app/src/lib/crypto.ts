/**
 * Symmetric encryption helpers for social account tokens.
 * AES-256-GCM with a key derived from ENCRYPTION_KEY via scrypt.
 * Used to store tokens encrypted at rest; never exposed to the browser.
 */
import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCb } from 'crypto';
import { promisify } from 'util';

const scrypt = promisify(scryptCb);

function getKey(encryptionKey: string): Promise<Buffer> {
  return scrypt(encryptionKey, 'lubella-social', 32) as Promise<Buffer>;
}

/**
 * Encrypt a plaintext string. Returns base64 (iv + authTag + ciphertext).
 */
export async function encrypt(plaintext: string): Promise<string> {
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey) throw new Error('ENCRYPTION_KEY is not configured');
  const key = await getKey(encryptionKey);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64');
}

/**
 * Decrypt a base64-encoded ciphertext (iv + authTag + ciphertext).
 */
export async function decrypt(ciphertextB64: string): Promise<string> {
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey) throw new Error('ENCRYPTION_KEY is not configured');
  const key = await getKey(encryptionKey);
  const buf = Buffer.from(ciphertextB64, 'base64');
  const iv = buf.subarray(0, 16);
  const authTag = buf.subarray(16, 32);
  const encrypted = buf.subarray(32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}
