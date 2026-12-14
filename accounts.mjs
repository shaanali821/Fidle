import {scrypt} from '@noble/hashes/scrypt.js';
import {fail} from './fidle.mjs';

const encoder = new TextEncoder();
const passwordCost = {N:32768,r:8,p:3,dkLen:32};

export function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),character => character.charCodeAt(0));
}

export function randomKey() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}

function digest(password,salt) {
  return scrypt(encoder.encode(password),decode(salt),passwordCost);
}

export function credentials(data,signup) {
  const username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_]{3,24}$/.test(username)) fail(400,'Use 3–24 letters, numbers or underscores for your username.');
  const password = typeof data.password === 'string' ? data.password : '';
  if (password.length < (signup ? 12 : 1) || password.length > 128) {
    fail(400,signup ? 'Use a password with 12–128 characters.' : 'Enter your password.');
  }
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (signup && (!name || name.length > 40)) fail(400,'Enter a display name up to 40 characters.');
  return {username,password,name,id:'username:' + username};
}

export function createPassword(password) {
  const salt = randomKey();
  return {salt,hash:encode(digest(password,salt))};
}

export function checkPassword(password,account) {
  const salt = account?.salt ?? encode(new Uint8Array(32));
  const expected = account ? decode(account.hash) : new Uint8Array(32);
  const actual = digest(password,salt);
  let difference = 0;
  for (let offset = 0; offset < actual.length; offset++) difference |= actual[offset] ^ expected[offset];
  return Boolean(account) && difference === 0;
}

export async function limitAuth(db,request,kind) {
  const now = Date.now();
  const address = request.headers.get('CF-Connecting-IP') || 'local';
  const source = await crypto.subtle.digest('SHA-256',encoder.encode(address));
  const bucket = kind + ':' + encode(new Uint8Array(source));
  const row = await db.prepare(`INSERT INTO fidle_auth_limits (bucket,expires_at,attempts) VALUES (?,?,1)
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING attempts`).bind(bucket,now + 900000,now,now).first();
  if (row.attempts > (kind === 'signup' ? 8 : 20)) fail(429,'Too many attempts. Try again in 15 minutes.');
  if (row.attempts === 1 && Math.random() < 0.05) {
    await db.prepare('DELETE FROM fidle_auth_limits WHERE expires_at < ?').bind(now).run();
  }
}
