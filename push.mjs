import {buildPushPayload} from '@block65/webcrypto-web-push';
import {limitRequests,sessionKey} from './accounts.mjs';
import {fail,requestData} from './fidle.mjs';
import {messageWriter} from './messages.mjs';

function vapid(env) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return {publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY,
    subject:'https://fidle-writing.shaanali8213.chatgpt.site'};
}

export function pushEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { fail(400,'Invalid notification subscription.'); }
  // Only browser push services are valid delivery destinations. Never follow redirects.
  const host = url.hostname;
  const allowed = host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com'
    || host.endsWith('.push.services.mozilla.com') || host === 'web.push.apple.com'
    || host.endsWith('.notify.windows.com');
  if (!allowed || url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || value.length > 2048) {
    fail(400,'This browser’s notification service is not supported.');
  }
  return url.href;
}

function keyBytes(value,length) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) fail(400,'Invalid notification subscription.');
  let bytes;
  try { bytes = Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c => c.charCodeAt(0)); }
  catch { fail(400,'Invalid notification subscription.'); }
  if (bytes.length !== length) fail(400,'Invalid notification subscription.');
  return bytes;
}

async function validSubscription(input) {
  if (!input || typeof input.endpoint !== 'string') fail(400,'Invalid notification subscription.');
  const endpoint = pushEndpoint(input.endpoint);
  const publicKey = keyBytes(input.keys?.p256dh,65);
  keyBytes(input.keys?.auth,16);
  try { await crypto.subtle.importKey('raw',publicKey,{name:'ECDH',namedCurve:'P-256'},false,[]); }
  catch { fail(400,'Invalid notification subscription.'); }
  return {endpoint,expirationTime:null,keys:{p256dh:input.keys.p256dh,auth:input.keys.auth}};
}

export async function deliverPush(env,subscription,data,transport = fetch) {
  const keys = vapid(env);
  if (!keys) return false;
  const endpoint = pushEndpoint(subscription.endpoint);
  const payload = await buildPushPayload({data,options:{ttl:300,urgency:'high'}},subscription,keys);
  const response = await transport(endpoint,{...payload,redirect:'error',signal:AbortSignal.timeout(8000)});
  if (response.status === 404 || response.status === 410) {
    await env.DB.prepare('DELETE FROM fidle_push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
  }
  return response.ok;
}

export async function notifyMessage(env,delivery,transport = fetch) {
  if (!vapid(env)) return;
  const rows = await env.DB.prepare(`SELECT push.endpoint,push.subscription FROM fidle_push_subscriptions AS push
    JOIN fidle_records AS session ON session.kind = 'session' AND session.id = push.session_key
    WHERE push.user_id = ? AND json_extract(session.value,'$.userId') = push.user_id
      AND json_extract(session.value,'$.expires') > ? AND NOT COALESCE(json_extract(session.value,'$.guest'),0)
    ORDER BY push.updated_at DESC LIMIT 10`).bind(delivery.recipientId,Date.now()).all();
  const data = {userId:delivery.recipientId,title:delivery.request ? 'New message request on Fidle' : 'New message on Fidle',
    body:delivery.request ? 'Someone wants to chat. Open Fidle to accept or decline.' : 'Open Fidle to read your message.',
    url:'#messages/' + delivery.senderId,tag:'fidle-message-' + delivery.senderId};
  await Promise.allSettled(rows.results.map(row => deliverPush(env,JSON.parse(row.subscription),data,transport)));
}

export async function handlePush(request,env,credentials) {
  if (!['GET','POST'].includes(request.method)) fail(405,'Method not supported.');
  await limitRequests(env.DB,request,'browse');
  const user = await messageWriter(env.DB,credentials);
  if (request.method === 'GET') return {body:{enabled:!!vapid(env),publicKey:env.VAPID_PUBLIC_KEY || null}};
  await limitRequests(env.DB,request,'write',user);
  const data = await requestData(request,8192);
  if (data.action === 'subscribe') {
    if (data.userId !== undefined && data.userId !== user) fail(409,'Your account changed. Open notification settings again.');
    if (!vapid(env)) fail(503,'Browser notifications are not configured yet.');
    const subscription = await validSubscription(data.subscription);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO fidle_push_subscriptions(endpoint,user_id,session_key,subscription,created_at,updated_at)
        VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,session_key=excluded.session_key,
        subscription=excluded.subscription,updated_at=excluded.updated_at`)
        .bind(subscription.endpoint,user,await sessionKey(credentials.token),JSON.stringify(subscription),now,now),
      env.DB.prepare(`DELETE FROM fidle_push_subscriptions WHERE user_id = ? AND endpoint NOT IN
        (SELECT endpoint FROM fidle_push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC,endpoint LIMIT 10)`).bind(user,user)
    ]);
    return {body:{subscribed:true}};
  }
  if (!['unsubscribe','test'].includes(data.action) || typeof data.endpoint !== 'string') fail(400,'Choose a notification action.');
  const endpoint = pushEndpoint(data.endpoint);
  if (data.action === 'unsubscribe') {
    await env.DB.prepare('DELETE FROM fidle_push_subscriptions WHERE endpoint = ? AND user_id = ?').bind(endpoint,user).run();
    return {body:{subscribed:false}};
  }
  const row = await env.DB.prepare('SELECT subscription FROM fidle_push_subscriptions WHERE endpoint = ? AND user_id = ?')
    .bind(endpoint,user).first();
  if (!row) fail(404,'Enable notifications on this browser first.');
  const sent = await deliverPush(env,JSON.parse(row.subscription),{userId:user,title:'Fidle notifications are on',
    body:'New messages can notify you even when the Fidle tab is closed.',url:'#messages',tag:'fidle-test'});
  if (!sent) fail(503,'The notification service could not deliver the test. Try enabling notifications again.');
  return {body:{sent:true}};
}
