import {sessionKey,limitRequests} from './accounts.mjs';
import {fail,requestData} from './fidle.mjs';

export const pagesUrl = 'https://shaanali821.github.io/Fidle/';
export const pagesOrigin = new URL(pagesUrl).origin;
export const sessionHeader = 'X-Fidle-Session';

export function pagesRequest(request) {
  return request.headers.get('Origin') === pagesOrigin;
}

const keyPattern = /^[A-Za-z0-9_-]{43}$/;
const idPattern = /^[0-9a-f-]{36}$/;

export async function beginPagesSignIn(request,env,token,androidVerifier) {
  await limitRequests(env.DB,request,'oauth');
  const android = Boolean(androidVerifier);
  const challenge = android ? (await sessionKey(androidVerifier)).slice('sha256:'.length)
    : (await requestData(request,1024)).challenge;
  if (!token || typeof challenge !== 'string' || !keyPattern.test(challenge)) fail(400,'Open Fidle to continue.');
  const ticket = crypto.randomUUID();
  const value = JSON.stringify({challenge,android,sessionRef:await sessionKey(token),expires:Date.now()+600000});
  await env.DB.prepare("INSERT INTO fidle_records (kind,id,value) VALUES ('pages-start',?,?)").bind(await sessionKey(ticket),value).run();
  return {body:{ticket}};
}

export async function pagesAttempt(db,ticket,consume = false) {
  if (typeof ticket !== 'string' || !idPattern.test(ticket)) return null;
  const predicate = "kind = 'pages-start' AND id = ? AND json_extract(value,'$.expires') > ?";
  const operation = consume ? 'DELETE FROM fidle_records WHERE ' + predicate + ' RETURNING value'
    : 'SELECT value FROM fidle_records WHERE ' + predicate;
  const row = await db.prepare(operation).bind(await sessionKey(ticket),Date.now()).first();
  return row ? JSON.parse(row.value) : null;
}

export async function finishPagesSignIn(request,env,androidVerifier) {
  await limitRequests(env.DB,request,'oauth');
  const data = await requestData(request,1024);
  const code = data.code;
  const verifier = androidVerifier === undefined ? data.verifier : androidVerifier;
  if (typeof code !== 'string' || !idPattern.test(code) || typeof verifier !== 'string' || !keyPattern.test(verifier)) {
    fail(400,'Start Google sign-in again.');
  }
  const binding = await sessionKey(verifier);
  const id = await sessionKey(code + '.' + binding.slice('sha256:'.length));
  const now = Date.now();
  const token = crypto.randomUUID();
  const criteria = "kind = 'pages-finish' AND id = ? AND json_extract(value,'$.expires') > ?";
  const [insert] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO fidle_records(kind,id,value)
      SELECT 'session',?,json_object('userId',json_extract(value,'$.userId'),'expires',?)
      FROM fidle_records WHERE ${criteria}`).bind(await sessionKey(token),now+2592000000,id,now),
    env.DB.prepare(`DELETE FROM fidle_records WHERE ${criteria}`).bind(id,now)
  ]);
  if (insert.meta.changes !== 1) fail(401,'Sign-in expired. Start again.');
  return token;
}
