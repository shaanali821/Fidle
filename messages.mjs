import {limitRequests,sessionKey} from './accounts.mjs';
import {fail,requestData} from './fidle.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pageSize = 50;
const projection = 'id, sender_id AS senderId, recipient_id AS recipientId, text, sent_at AS time';
const registered = "kind = 'account' AND id >= 'username:' AND id < 'username;' AND json_extract(value,'$.userId') = ?";

async function messageWriter(db,credentials) {
  if (!credentials.token || (!credentials.accountCookie && !credentials.pages)) fail(401,'Sign in to send or read messages.');
  const key = await sessionKey(credentials.token);
  const row = await db.prepare("SELECT value FROM fidle_records WHERE kind = 'session' AND id IN (?,?) ORDER BY id = ? DESC LIMIT 1")
    .bind(key,credentials.token,key).first();
  const session = row && JSON.parse(row.value);
  if (!session || session.guest || !session.userId || !(session.expires > Date.now())) fail(401,'Sign in to send or read messages.');
  if (!await db.prepare('SELECT 1 FROM fidle_records WHERE ' + registered).bind(session.userId).first()) {
    fail(403,'Choose a username to use messages.');
  }
  return session.userId;
}

async function inbox(db,user) {
  const result = await db.prepare(`WITH directions AS (
    SELECT recipient_id AS peer, MAX(id) AS latest FROM fidle_direct_messages WHERE sender_id = ? GROUP BY recipient_id
    UNION ALL
    SELECT sender_id AS peer, MAX(id) AS latest FROM fidle_direct_messages WHERE recipient_id = ? GROUP BY sender_id
  ), threads AS (SELECT peer, MAX(latest) AS latest FROM directions GROUP BY peer)
  SELECT peer, ${projection} FROM threads JOIN fidle_direct_messages ON id = latest ORDER BY id DESC`)
    .bind(user,user).all();
  return {threads:result.results};
}

async function thread(db,user,peer,params) {
  const after = params.get('after');
  const before = params.get('before');
  const cursor = Number(after ?? before ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0 || (after !== null && before !== null)) {
    fail(400,'That message page is unavailable.');
  }
  const forward = after !== null;
  const filter = forward ? 'AND id > ?' : before !== null ? 'AND id < ?' : '';
  const order = forward ? 'ASC' : 'DESC';
  const args = filter ? [user,peer,cursor,peer,user,cursor] : [user,peer,peer,user];
  const result = await db.prepare(`SELECT ${projection} FROM (
    SELECT * FROM fidle_direct_messages WHERE sender_id = ? AND recipient_id = ? ${filter}
    UNION ALL
    SELECT * FROM fidle_direct_messages WHERE sender_id = ? AND recipient_id = ? ${filter}
  ) ORDER BY id ${order} LIMIT ${pageSize+1}`).bind(...args).all();
  const more = result.results.length > pageSize;
  const messages = result.results.slice(0,pageSize);
  if (!forward) messages.reverse();
  return {messages,more};
}

export async function handleMessages(request,url,env,credentials) {
  const db = env.DB;
  const method = request.method;
  if (method !== 'GET' && method !== 'POST') fail(405,'Method not supported.');
  await limitRequests(db,request,'browse');
  const user = await messageWriter(db,credentials);
  if (method === 'POST') await limitRequests(db,request,'dm',user);
  const data = method === 'POST' ? await requestData(request,12000) : null;
  const peer = data ? data.peer : url.searchParams.get('peer');
  if (method === 'GET' && peer === null) return {body:await inbox(db,user)};
  if (typeof peer !== 'string' || !uuid.test(peer) || peer === user
    || !await db.prepare('SELECT 1 FROM fidle_records WHERE ' + registered).bind(peer).first()) {
    fail(404,'That writer isn’t available for messages.');
  }
  if (method === 'GET') return {body:await thread(db,user,peer,url.searchParams)};
  const message = typeof data.text === 'string' ? data.text.trim() : '';
  if (!message || message.length > 1000 || typeof data.clientId !== 'string' || !uuid.test(data.clientId)) {
    fail(400,'Enter a message of 1–1,000 characters.');
  }
  const inserted = await db.prepare(`INSERT INTO fidle_direct_messages(sender_id,recipient_id,text,sent_at,client_id)
    VALUES (?,?,?,?,?) ON CONFLICT(sender_id,client_id) DO NOTHING RETURNING ${projection}`)
    .bind(user,peer,message,Date.now(),data.clientId).first();
  const saved = inserted ?? await db.prepare(`SELECT ${projection} FROM fidle_direct_messages WHERE sender_id = ? AND client_id = ?`)
    .bind(user,data.clientId).first();
  if (!saved || saved.recipientId !== peer || saved.text !== message) fail(409,'That message couldn’t be retried. Send it again.');
  return {body:{message:saved}};
}
