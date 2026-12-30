import {limitRequests,sessionKey} from './accounts.mjs';
import {fail,requestData} from './fidle.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pageSize = 50;
const projection = 'id, sender_id AS senderId, recipient_id AS recipientId, text, sent_at AS time';
const registered = "kind = 'account' AND id >= 'username:' AND id < 'username;' AND json_extract(value,'$.userId') = ?";

export async function messageWriter(db,credentials) {
  if (!credentials.token || (!credentials.accountCookie && !credentials.pages)) fail(401,'Sign in to send or read messages.');
  const key = await sessionKey(credentials.token);
  const row = await db.prepare("SELECT value FROM fidle_records WHERE kind = 'session' AND id IN (?,?) ORDER BY id = ? DESC LIMIT 1")
    .bind(key,credentials.token,key).first();
  const session = row && JSON.parse(row.value);
  if (!session || session.guest || !session.userId || !(session.expires > Date.now())) fail(401,'Sign in to send or read messages.');
  if (!await db.prepare('SELECT 1 FROM fidle_records WHERE ' + registered).bind(session.userId).first()) {
    fail(403,'Choose a username to use messages.');
  }
  const profile = await db.prepare("SELECT json_extract(value,'$.banned') AS banned FROM fidle_records WHERE kind='user' AND id=?").bind(session.userId).first();
  if (!profile || profile.banned) fail(403,'Account unavailable.');
  return session.userId;
}

const pair = (user,peer) => [user,peer].sort();
const between = '(sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)';

async function relationship(db,user,peer) {
  const row = await db.prepare('SELECT status, requester_id AS requesterId FROM fidle_message_requests WHERE user_low = ? AND user_high = ?')
    .bind(...pair(user,peer)).first();
  if (row) return row;
  // Conversations from before message requests remain open without a data migration.
  const existing = await db.prepare('SELECT 1 FROM fidle_direct_messages WHERE ' + between + ' LIMIT 1')
    .bind(user,peer,peer,user).first();
  return {status:existing ? 'accepted' : 'new',requesterId:null};
}

async function requestCount(db,user) {
  const row = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM fidle_message_requests WHERE recipient_id = ? AND status = 'pending'
      AND NOT EXISTS(SELECT 1 FROM fidle_conversation_settings WHERE owner = recipient_id AND contact = requester_id AND (blocked OR muted))) +
    (SELECT COUNT(DISTINCT message.sender_id) FROM fidle_direct_messages AS message
      LEFT JOIN fidle_message_requests AS request ON request.user_low = MIN(?,message.sender_id) AND request.user_high = MAX(?,message.sender_id)
      LEFT JOIN fidle_message_reads AS reads ON reads.user_id = ? AND reads.peer_id = message.sender_id
      WHERE NOT EXISTS(SELECT 1 FROM fidle_conversation_settings WHERE owner = message.recipient_id
        AND contact = message.sender_id AND (blocked OR muted OR deleted_through >= message.id))
        AND message.recipient_id = ? AND message.id > COALESCE(reads.last_read_id,0)
        AND COALESCE(request.status,'accepted') = 'accepted') AS count`).bind(user,user,user,user,user).first();
  return row.count;
}

async function messageNotifications(db,user) {
  const result = await db.prepare(`WITH latest AS (
    SELECT sender_id AS peer, MAX(id) AS messageId FROM fidle_direct_messages WHERE recipient_id = ? GROUP BY sender_id
  )
  SELECT latest.peer, latest.messageId, message.sent_at AS time, substr(message.text,1,150) AS preview,
    json_extract(profile.value,'$.name') AS author,
    COALESCE(request.status,'accepted') AS status, COALESCE(reads.last_read_id,0) >= message.id AS isRead
  FROM latest JOIN fidle_direct_messages AS message ON message.id = latest.messageId
  JOIN fidle_records AS profile ON profile.kind = 'user' AND profile.id = latest.peer
  LEFT JOIN fidle_message_requests AS request ON request.user_low = MIN(?,latest.peer) AND request.user_high = MAX(?,latest.peer)
  LEFT JOIN fidle_message_reads AS reads ON reads.user_id = ? AND reads.peer_id = latest.peer
  WHERE COALESCE(request.status,'accepted') <> 'declined' AND NOT EXISTS(
    SELECT 1 FROM fidle_conversation_settings WHERE owner = message.recipient_id AND contact = latest.peer
      AND (blocked OR muted OR deleted_through >= message.id)) AND NOT COALESCE(json_extract(profile.value,'$.banned'),0)
  ORDER BY message.id DESC LIMIT 100`).bind(user,user,user,user).all();
  return {items:result.results.map(row => ({id:'message:' + row.messageId,peer:row.peer,messageId:row.messageId,
    time:row.time,preview:row.preview,author:row.author || 'A writer',read:Boolean(row.isRead),
    kind:row.status === 'pending' ? 'message-request' : 'message',
    title:row.status === 'pending' ? 'Message request' : 'Private conversation'}))};
}

async function inbox(db,user) {
  const result = await db.prepare(`WITH directions AS (
    SELECT recipient_id AS peer, MAX(id) AS latest FROM fidle_direct_messages WHERE sender_id = ? GROUP BY recipient_id
    UNION ALL
    SELECT sender_id AS peer, MAX(id) AS latest FROM fidle_direct_messages WHERE recipient_id = ? GROUP BY sender_id
  ), threads AS (SELECT peer, MAX(latest) AS latest FROM directions GROUP BY peer)
  SELECT peer, fidle_direct_messages.id, sender_id AS senderId, fidle_direct_messages.recipient_id AS recipientId,
    text, sent_at AS time, COALESCE(request.status,'accepted') AS status,
    request.requester_id AS requesterId, pinned, favorite, muted, blocked,
    EXISTS(SELECT 1 FROM fidle_direct_messages AS incoming
      WHERE incoming.sender_id = peer AND incoming.recipient_id = ? AND incoming.id > MAX(COALESCE(reads.last_read_id,0),COALESCE(deleted_through,0))) AS unread
  FROM threads JOIN fidle_direct_messages ON id = latest
  LEFT JOIN fidle_message_requests AS request ON request.user_low = MIN(?,peer) AND request.user_high = MAX(?,peer)
  LEFT JOIN fidle_message_reads AS reads ON reads.user_id = ? AND reads.peer_id = peer
  LEFT JOIN fidle_conversation_settings ON owner = ? AND contact = peer
  WHERE COALESCE(request.status,'accepted') <> 'declined' AND id > COALESCE(deleted_through,0)
  ORDER BY COALESCE(pinned,0) DESC, COALESCE(favorite,0) DESC, id DESC`)
    .bind(user,user,user,user,user,user,user).all();
  const incoming = item => !item.blocked && item.status === 'pending' && item.requesterId !== user;
  return {threads:result.results.filter(item => !incoming(item)),requests:result.results.filter(incoming),count:await requestCount(db,user)};
}

async function thread(db,user,peer,params,cutoff) {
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
  ) WHERE id > ? ORDER BY id ${order} LIMIT ${pageSize+1}`).bind(...args,cutoff).all();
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
  const data = method === 'POST' ? await requestData(request,12000) : null;
  if (method === 'POST' && data.action !== 'read') await limitRequests(db,request,'dm',user);
  const peer = data ? data.peer : url.searchParams.get('peer');
  if (method === 'GET' && peer === null) {
    if (url.searchParams.get('notifications') === '1') return {body:await messageNotifications(db,user)};
    return {body:url.searchParams.get('requests') === 'count' ? {count:await requestCount(db,user)} : await inbox(db,user)};
  }
  if (typeof peer !== 'string' || !uuid.test(peer) || peer === user
    || !await db.prepare('SELECT 1 FROM fidle_records WHERE ' + registered).bind(peer).first()) {
    fail(404,'That writer isn’t available for messages.');
  }
  const profile = await db.prepare("SELECT json_extract(value,'$.banned') AS banned FROM fidle_records WHERE kind='user' AND id=?").bind(peer).first();
  if (!profile || profile.banned) fail(404,'That writer isn’t available for messages.');
  const settings = await db.prepare(`SELECT pinned,favorite,muted,blocked,deleted_through AS cutoff
    FROM fidle_conversation_settings WHERE owner=? AND contact=?`).bind(user,peer).first() || {cutoff:0};
  const other = await db.prepare('SELECT blocked,muted FROM fidle_conversation_settings WHERE owner=? AND contact=?')
    .bind(peer,user).first();
  if (method === 'GET') {
    const request = await relationship(db,user,peer);
    if (settings.blocked || other?.blocked) request.status = 'blocked';
    return {body:{...await thread(db,user,peer,url.searchParams,settings.cutoff),request,settings}};
  }
  const options = {pin:'pinned',favorite:'favorite',mute:'muted',block:'blocked'};
  if (typeof data.action === 'string' && Object.hasOwn(options,data.action)) {
    if (typeof data.enabled !== 'boolean') fail(400,'Choose a setting.');
    const column = options[data.action];
    await db.prepare(`INSERT INTO fidle_conversation_settings(owner,contact,${column}) VALUES (?,?,?)
      ON CONFLICT(owner,contact) DO UPDATE SET ${column}=excluded.${column}`).bind(user,peer,+data.enabled).run();
    return {body:{ok:true}};
  }
  if (data.action === 'delete') {
    await db.batch([
      db.prepare(`UPDATE fidle_message_requests SET status='declined', updated_at=?
        WHERE recipient_id=? AND requester_id=? AND status='pending'`).bind(Date.now(),user,peer),
      db.prepare(`INSERT INTO fidle_conversation_settings(owner,contact,deleted_through)
        SELECT ?,?,COALESCE(MAX(id),0) FROM fidle_direct_messages WHERE ${between}
        ON CONFLICT(owner,contact) DO UPDATE SET deleted_through=excluded.deleted_through,pinned=0,favorite=0`)
        .bind(user,peer,user,peer,peer,user)
    ]);
    return {body:{ok:true}};
  }
  if (settings.blocked || other?.blocked) fail(403,'Messaging is unavailable.');
  if (data.action === 'read') {
    // A receipt may only cover an actual incoming message in this user's thread.
    if (!Number.isSafeInteger(data.upTo) || data.upTo < 1 || !await db.prepare(
      'SELECT 1 FROM fidle_direct_messages WHERE id = ? AND sender_id = ? AND recipient_id = ?')
      .bind(data.upTo,peer,user).first()) fail(400,'That message is unavailable.');
    await db.prepare(`INSERT INTO fidle_message_reads(user_id,peer_id,last_read_id) VALUES (?,?,?)
      ON CONFLICT(user_id,peer_id) DO UPDATE SET last_read_id = MAX(last_read_id,excluded.last_read_id)`)
      .bind(user,peer,data.upTo).run();
    return {body:{readThrough:data.upTo}};
  }
  if (data.action !== undefined) {
    if (!['accept','decline'].includes(data.action)) fail(400,'Choose Accept or Decline.');
    const status = data.action === 'accept' ? 'accepted' : 'declined';
    await db.prepare("UPDATE fidle_message_requests SET status = ?, updated_at = ? WHERE user_low = ? AND user_high = ? AND recipient_id = ? AND status = 'pending'")
      .bind(status,Date.now(),...pair(user,peer),user).run();
    const current = await relationship(db,user,peer);
    if (current.requesterId !== peer || current.status !== status) fail(409,'That message request is no longer available.');
    return {body:{request:current}};
  }
  const message = typeof data.text === 'string' ? data.text.trim() : '';
  if (!message || message.length > 1000 || typeof data.clientId !== 'string' || !uuid.test(data.clientId)) {
    fail(400,'Enter a message of 1–1,000 characters.');
  }
  const now = Date.now();
  // A single transaction serializes opposite-direction first sends and retries.
  // Only one introductory message is allowed until the recipient accepts.
  const committed = await db.batch([
    db.prepare(`INSERT INTO fidle_message_requests(user_low,user_high,requester_id,recipient_id,status,created_at,updated_at)
      SELECT ?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM fidle_direct_messages WHERE ${between}) THEN 'accepted' ELSE 'pending' END,?,?
      WHERE NOT EXISTS(SELECT 1 FROM fidle_direct_messages WHERE sender_id = ? AND client_id = ?)
      ON CONFLICT(user_low,user_high) DO NOTHING`)
      .bind(...pair(user,peer),user,peer,user,peer,peer,user,now,now,user,data.clientId),
    db.prepare(`INSERT INTO fidle_direct_messages(sender_id,recipient_id,text,sent_at,client_id)
      SELECT ?,?,?,?,? FROM fidle_message_requests
      WHERE user_low = ? AND user_high = ?
        AND NOT EXISTS(SELECT 1 FROM fidle_conversation_settings WHERE blocked AND
          ((owner=user_low AND contact=user_high) OR (owner=user_high AND contact=user_low)))
        AND (status = 'accepted' OR
        (status = 'pending' AND requester_id = ? AND NOT EXISTS(SELECT 1 FROM fidle_direct_messages WHERE ${between})))
      ON CONFLICT(sender_id,client_id) DO NOTHING`)
      .bind(user,peer,message,now,data.clientId,...pair(user,peer),user,user,peer,peer,user)
  ]);
  const saved = await db.prepare(`SELECT ${projection} FROM fidle_direct_messages WHERE sender_id = ? AND client_id = ?`)
    .bind(user,data.clientId).first();
  if (!saved) fail(403,'This conversation must be accepted before you can send more messages.');
  if (!saved || saved.recipientId !== peer || saved.text !== message) fail(409,'That message couldn’t be retried. Send it again.');
  const relation = await relationship(db,user,peer);
  return {body:{message:saved,request:relation},
    ...(committed[1].meta.changes === 1 && !other?.muted ? {delivery:{senderId:user,recipientId:peer,request:relation.status === 'pending'}} : {})};
}
