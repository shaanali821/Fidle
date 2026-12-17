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

export function usernameInput(value) {
  if (typeof value !== 'string' || value.length < 3 || value.length > 24 || /[^A-Za-z0-9_]/.test(value)) {
    fail(400,'Use 3–24 letters, numbers or underscores for your username.');
  }
  const username = value.toLowerCase();
  return {username,id:'username:' + username};
}

export function credentials(data,signup) {
  const input = usernameInput(data.username);
  const password = typeof data.password === 'string' ? data.password : '';
  if (password.length < (signup ? 12 : 1) || password.length > 128) {
    fail(400,signup ? 'Use a password with 12–128 characters.' : 'Enter your password.');
  }
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (signup && (!name || name.length > 40)) fail(400,'Enter a display name up to 40 characters.');
  return {...input,password,name};
}

export function createPassword(password) {
  const salt = randomKey();
  return {salt,hash:encode(digest(password,salt))};
}

export function checkPassword(password,account) {
  const hasPassword = typeof account?.hash === 'string' && typeof account.salt === 'string';
  const salt = hasPassword ? account.salt : encode(new Uint8Array(32));
  const expected = hasPassword ? decode(account.hash) : new Uint8Array(32);
  const actual = digest(password,salt);
  let difference = 0;
  for (let offset = 0; offset < actual.length; offset++) difference |= actual[offset] ^ expected[offset];
  return hasPassword && difference === 0;
}

export async function sessionKey(token) {
  const bytes = await crypto.subtle.digest('SHA-256',encoder.encode(token));
  return 'sha256:' + encode(new Uint8Array(bytes));
}

const limits = {
  signup:8, signin:30, username:12, oauth:30, guest:60, write:180, dm:90, create:30, read:900, browse:1500
};

export async function limitRequests(db,request,kind,subject) {
  const now = Date.now();
  const address = request.headers.get('CF-Connecting-IP') || 'local';
  const source = await crypto.subtle.digest('SHA-256',encoder.encode(subject ?? address));
  const bucket = kind + ':' + encode(new Uint8Array(source));
  const row = await db.prepare(`INSERT INTO fidle_auth_limits (bucket,expires_at,attempts) VALUES (?,?,1)
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING attempts`).bind(bucket,now + 900000,now,now).first();
  if (row.attempts > limits[kind]) fail(429,'Too many attempts. Try again in 15 minutes.');
  if (row.attempts === 1 && Math.random() < 0.05) {
    await db.batch([
      db.prepare('DELETE FROM fidle_auth_limits WHERE bucket IN (SELECT bucket FROM fidle_auth_limits WHERE expires_at < ? LIMIT 100)').bind(now),
      db.prepare(`DELETE FROM fidle_records WHERE rowid IN (
        SELECT rowid FROM fidle_records WHERE kind IN ('invite','session','pages-start','pages-finish') AND json_extract(value,'$.expires') <= ? LIMIT 100
      )`).bind(now)
    ]);
  }
}
