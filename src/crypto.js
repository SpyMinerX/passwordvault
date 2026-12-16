'use strict';

const crypto = require('crypto');

// Key-explicit primitives. The rotation script uses these directly so it does not
// have to load the full app config (LDAP settings etc.).

function parseKey(hex) {
  const key = Buffer.from(hex || '', 'hex');
  if (key.length !== 32) throw new Error('Master key must be exactly 64 hex characters (32 bytes)');
  return key;
}

function encryptWith(key, plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return { ciphertext: null, iv: null };
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Store: base64(16-byte tag + ciphertext)
  return {
    ciphertext: Buffer.concat([tag, encrypted]).toString('base64'),
    iv: iv.toString('base64'),
  };
}

function decryptWith(key, ciphertextB64, ivB64) {
  if (!ciphertextB64 || !ivB64) return '';
  const iv = Buffer.from(ivB64, 'base64');
  const combined = Buffer.from(ciphertextB64, 'base64');
  const tag = combined.subarray(0, 16);
  const ciphertext = combined.subarray(16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function hmacWith(key, plaintext) {
  if (!plaintext) return null;
  return crypto.createHmac('sha256', key).update(plaintext, 'utf8').digest('hex');
}

function scoreStrength(password) {
  if (!password) return 'none';
  const missing = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(r => !r.test(password)).length;
  if (password.length < 8 || missing >= 3) return 'weak';
  if (password.length < 12 || missing > 0) return 'fair';
  return 'strong';
}

// App-level helpers bound to MASTER_KEY from config (loaded lazily)
let _masterKey;
function getMasterKey() {
  if (!_masterKey) _masterKey = parseKey(require('./config').masterKey);
  return _masterKey;
}

const encrypt = (plaintext) => encryptWith(getMasterKey(), plaintext);
const decrypt = (ciphertextB64, ivB64) => decryptWith(getMasterKey(), ciphertextB64, ivB64);
const computeHmac = (plaintext) => hmacWith(getMasterKey(), plaintext);

module.exports = {
  encrypt, decrypt, computeHmac, scoreStrength,
  parseKey, encryptWith, decryptWith, hmacWith,
};
