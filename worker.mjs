import {notifications,recordActivity} from './notifications.mjs';
import {isOwner,moderate} from './moderation.mjs';
import {createService,fail,initialState,requestData,reservedUsername} from './fidle.mjs';
import {randomKey,checkPassword,createPassword,credentials,limitRequests,sessionKey,usernameInput} from './accounts.mjs';
import {handleOAuth,providers} from './oauth.mjs';
import {beginPagesSignIn,finishPagesSignIn,pagesOrigin,pagesRequest,sessionHeader} from './pages.mjs';
import {handleMessages} from './messages.mjs';
import {handlePush,notifyMessage} from './push.mjs';
import assets from './site-assets.mjs';

const dictionaries = {user:'users',session:'sessions',chat:'chats'};
const collections = {post:'posts',space:'spaces',community:'communities',invite:'invites'};
const maxRetries = 8;

function apiResponse(result,cookies = [],token) {
  const headers = new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if (token) headers.set(sessionHeader,token);
  for (const cookie of cookies) headers.append('Set-Cookie',cookie);
  if (result.status === 204) return new Response(null,{status:204,headers});
  headers.set('Content-Type','application/json; charset=utf-8');
  return new Response(JSON.stringify(result.body),{status:result.status ?? 200,headers});
}

function tokenFrom(request) {
  if (pagesRequest(request)) {
    const token = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f-]{36})$/)?.[1];
    return {token,accountCookie:true,pages:true};
  }
  const header = request.headers.get('cookie') ?? '';
  const url = new URL(request.url);
  const local = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  function cookie(name) {
    return header.match(new RegExp('(?:^|;\\s*)' + name + '=([0-9a-f-]{36})(?:;|$)'))?.[1];
  }
  const account = cookie('__Host-fidle-account') ?? (local && cookie('fidle-account'));
  if (account) return {token:account,accountCookie:true};
  const guest = cookie('__Host-fidle-guest') ?? (local && cookie('fidle-guest'));
  if (guest) return {token:guest,accountCookie:false};
  return {token:cookie('fidle'),accountCookie:false,legacyGuest:true};
}

function sessionCookie(name,value,maxAge) {
  return name + '=' + value + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Lax';
}

function guestCookies(token) {
  return [sessionCookie('__Host-fidle-account','',0),sessionCookie('fidle','',0),
    sessionCookie('__Host-fidle-guest',token,31536000)];
}

async function readState(db, token, accountId, room, cursor = 0, inviteToken) {
  const key = token?.startsWith('sha256:') ? token : token ? await sessionKey(token) : '';
  const queries = [
    db.prepare('SELECT revision FROM fidle_revision WHERE id = 1'),
    db.prepare(`SELECT json_extract(value,'$.userId') AS userId, substr(id,10) AS username
      FROM fidle_records WHERE kind = 'account' AND id >= 'username:' AND id < 'username;'`),
    db.prepare(`SELECT kind,id,value FROM fidle_records
      WHERE kind IN ('user','post','space','community') OR (kind = 'session' AND id IN (?,?))
        OR (kind = 'account' AND id = ?) OR (kind = 'invite' AND id IN (?,?))
      ORDER BY rowid DESC`).bind(key,token ?? '',accountId ?? '',inviteToken ?? '',inviteToken ? await sessionKey(inviteToken) : '')
  ];
  if (room) queries.push(
    db.prepare(`SELECT value FROM (
      SELECT message.key AS position,message.value FROM fidle_records AS legacy,json_each(legacy.value) AS message
      WHERE legacy.kind = 'chat' AND legacy.id = ? AND message.key >= ? AND message.key < ?
      UNION ALL SELECT position,value FROM fidle_messages WHERE room = ? AND position >= ? AND position < ?
    ) ORDER BY position LIMIT 100`).bind(room,cursor,cursor+100,room,cursor,cursor+100),
    db.prepare(`SELECT COALESCE(
      (SELECT MAX(position)+1 FROM fidle_messages WHERE room = ?),
      (SELECT json_array_length(value) FROM fidle_records WHERE kind = 'chat' AND id = ?),0) AS total,
      (SELECT value FROM fidle_records WHERE kind='moderation' AND id='global') AS moderationVersion`).bind(room,room)
  );
  const [head,usernames,records,messages,latest] = await db.batch(queries);
  const revision = head.results[0].revision;
  const state = revision === 0 ? initialState() : {users:{},sessions:{},chats:{},posts:[],spaces:[],communities:[],invites:[]};
  state.usernames = new Map(usernames.results.map(({userId,username}) => [userId,username]));
  if (revision > 0 && room) {
    state.chatPage = {room,cursor,...latest.results[0]};
    state.chats = Object.create(null);
    state.chats[room] = messages.results.map(row => JSON.parse(row.value));
  }
  const previous = new Map();
  let account;
  for (const {kind,id,value} of records.results) {
    const item = JSON.parse(value);
    previous.set(kind + '/' + id,value);
    if (kind === 'session') state.sessions[token] = item;
    else if (kind === 'account') account = item;
    else if (kind === 'invite') state.invites.push({...item,token:inviteToken});
    else if (Object.hasOwn(dictionaries,kind)) state[dictionaries[kind]][id] = item;
    else state[collections[kind]].push(item);
  }
  state.posts.sort((a,b) => b.time-a.time);
  if (revision > 0) {
    state.spaces.reverse();
    state.communities.reverse();
  }
  return {revision,state,previous,account,accountId};
}

async function writeState(db, {revision,state,previous,account,accountId,pagesGrant}) {
  const writeId = crypto.randomUUID();
  const statements = [db.prepare('UPDATE fidle_revision SET revision = revision + 1, write_id = ? WHERE id = 1 AND revision = ?')
    .bind(writeId,revision)];
  const guard = 'EXISTS (SELECT 1 FROM fidle_revision WHERE id = 1 AND write_id = ?)';
  const upsert = db.prepare(`INSERT INTO fidle_records (kind,id,value)
    SELECT ?,?,? WHERE ${guard} ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value`);
  const remove = db.prepare(`DELETE FROM fidle_records WHERE kind = ? AND id = ? AND ${guard}`);
  function put(kind,id,data) {
    const key = kind + '/' + id;
    const value = JSON.stringify(data);
    if (value !== previous.get(key)) {
      if (value.length > 300000 && new TextEncoder().encode(value).byteLength > 1500000) {
        fail(409,'This item has reached its storage limit.');
      }
      statements.push(upsert.bind(kind,id,value,writeId));
    }
    previous.delete(key);
  }

  for (const [id,user] of Object.entries(state.users)) {
    const {photo,...profile} = user;
    put('user',id,profile);
    if (photo) put('photo',id,{version:user.photoVersion,data:photo});
    else if (photo === '') statements.push(remove.bind('photo',id,writeId));
  }
  for (const [token,session] of Object.entries(state.sessions)) put('session',await sessionKey(token),session);
  if (state.redaction) {
    const {position,message} = state.redaction;
    put('moderation','global',writeId);
    const value = JSON.stringify(message);
    statements.push(db.prepare(`UPDATE fidle_messages SET value=? WHERE room='global' AND position=? AND ${guard}`).bind(value,position,writeId));
    statements.push(db.prepare(`UPDATE fidle_records SET value=json_replace(value,?,json(?))
      WHERE kind='chat' AND id='global' AND ${guard}`).bind('$['+position+']',value,writeId));
  }
  const append = db.prepare(`INSERT INTO fidle_messages (room,position,value) SELECT ?,?,? WHERE ${guard}`);
  if (revision === 0) {
    for (const [room,messages] of Object.entries(state.chats)) {
      messages.forEach((message,position) => statements.push(append.bind(room,position,JSON.stringify(message),writeId)));
    }
  } else if (state.pendingMessage) {
    const {room,position,message} = state.pendingMessage;
    statements.push(append.bind(room,position,JSON.stringify(message),writeId));
  }
  for (const [kind,name] of Object.entries(collections)) {
    for (const item of state[name]) {
      if (kind === 'invite') {
        const {token,...invitation} = item;
        put(kind,await sessionKey(token),invitation);
      } else put(kind,item.id,item);
    }
  }
  if (account) put('account',accountId,account);
  if (pagesGrant) put('pages-finish',pagesGrant.id,pagesGrant.value);
  for (const key of previous.keys()) {
    const [kind,id] = key.split('/');
    statements.push(remove.bind(kind,id,writeId));
  }
  return db.batch(statements);
}

function accountBody(body,signedIn,env,posts) {
  body.user.signedIn = signedIn;
  body.user.admin = isOwner(body.user,signedIn,env);
  if (body.user.admin) body.user.reportCount = posts.reduce((n,p)=>n+(p.reports?.length || 0),0);
  body.user.needsUsername = signedIn && !body.user.username;
  body.authProviders = providers(env);
  return body;
}

async function accountSession(request,env,action,identity,pagesAttempt) {
  const {token,accountCookie,legacyGuest,pages} = pagesAttempt
    ? {token:pagesAttempt.sessionRef,accountCookie:true,pages:true}
    : tokenFrom(request);
  const code = pagesAttempt && crypto.randomUUID();
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const context = await readState(env.DB,token,identity?.id);
    const service = createService(context.state);
    let auth;
    let cookies;
    let signedIn = true;
    let nextToken;
    if (action === 'signout') {
      if (token) delete context.state.sessions[token];
      auth = service.authenticate(undefined);
      nextToken = auth.session;
      cookies = guestCookies(nextToken);
      signedIn = false;
    } else if (action === 'username') {
      auth = service.authenticate(token,sessionCookieType(context,token,pages,accountCookie),legacyGuest);
      if (!auth.signedIn) fail(401,'Sign in before choosing a username.');
      const current = context.state.usernames.get(auth.user.id);
      if (current === identity.username) return {body:accountBody(service.snapshot(auth.user),true,env,context.state.posts)};
      if (current) fail(409,'Your account already has a username.');
      if (context.account) fail(409,'That username is taken.');
      context.account = {userId:auth.user.id};
      context.state.usernames.set(auth.user.id,identity.username);
    } else {
      if (action === 'signup' && context.account) fail(409,'That username is taken.');
      if (action === 'signin' && (!context.account || context.account.hash !== identity.hash)) fail(401,'Username or password is incorrect.');
      if (!context.account) {
        auth = service.authenticate(token,sessionCookieType(context,token,pages,accountCookie),legacyGuest,context.previous.has('session/' + token));
        if (auth.signedIn) fail(409,'Sign out of this account before creating another.');
        if (identity.name) auth.user.name = identity.name;
        context.account = {userId:auth.user.id,...identity.password};
        if (action === 'signup') context.state.usernames.set(auth.user.id,identity.username);
      }
      const user = context.state.users[context.account.userId];
      if (!user) fail(401,'Could not open that account.');
      if (user.banned) fail(403,"This account is banned.");
      auth = {user,...(auth?.session && {session:auth.session})};
      if (pagesAttempt) {
        delete context.state.sessions[token];
        if (auth.session) delete context.state.sessions[auth.session];
        context.pagesGrant = {
          id:await sessionKey(code + '.' + pagesAttempt.challenge),
          value:{userId:user.id,expires:Date.now()+120000}
        };
      } else {
        nextToken = service.rotateSession(auth,token,user.id);
        cookies = [sessionCookie('fidle','',0),sessionCookie('__Host-fidle-guest','',0),sessionCookie('__Host-fidle-account',nextToken,2592000)];
      }
    }
    const [commit] = await writeState(env.DB,context);
    if (commit.meta.changes === 1) return {body:accountBody(service.snapshot(auth.user),signedIn,env,context.state.posts),cookies:pages ? [] : cookies,token:pages ? nextToken : undefined,code};
  }
  fail(503,'Fidle is busy. Please try again.');
}

function sessionCookieType(context,token,pages,accountCookie) {
  return pages ? context.state.sessions[token]?.guest !== true : accountCookie;
}

async function handleAccount(request,url,env) {
  const action = url.pathname.slice('/api/auth/'.length);
  if (request.method !== 'POST' || !['signup','signin','signout','username'].includes(action)) fail(404,'Page not found.');
  await limitRequests(env.DB,request,action === 'signout' ? 'guest' : action === 'username' ? 'write' : action);
  const data = await requestData(request,4096);
  if (action === 'signout') {
    const result = await accountSession(request,env,action);
    const token = tokenFrom(request).token;
    if (token) await env.DB.prepare('DELETE FROM fidle_push_subscriptions WHERE session_key = ?').bind(await sessionKey(token)).run();
    return apiResponse(result,result.cookies,result.token);
  }
  if (action === 'username') {
    const input = usernameInput(data.username);
    if (reservedUsername(input.username)) fail(409,'That username is taken.');
    return apiResponse(await accountSession(request,env,action,input));
  }
  const input = credentials(data,action === 'signup');
  if (action === 'signup' && reservedUsername(input.username)) fail(409,'That username is taken.');
  if (action === 'signin') await limitRequests(env.DB,request,'username',input.id);
  const row = await env.DB.prepare("SELECT value FROM fidle_records WHERE kind = 'account' AND id = ?").bind(input.id).first();
  const account = row ? JSON.parse(row.value) : null;
  if (action === 'signin' && !checkPassword(input.password,account)) fail(401,'Username or password is incorrect.');
  if (action === 'signup' && account) fail(409,'That username is taken.');
  const identity = action === 'signup'
    ? {id:input.id,username:input.username,name:input.name,password:createPassword(input.password)}
    : {id:input.id,hash:account.hash};
  const result = await accountSession(request,env,action,identity);
  return apiResponse(result,result.cookies,result.token);
}

async function handleApi(request, url, env) {
  const db = env.DB;
  const {token,accountCookie,legacyGuest,pages} = tokenFrom(request);
  const method = request.method;
  if (method !== 'POST' && method !== 'GET') fail(405,'Method not supported.');
  const creation = ['/api/space','/api/community','/api/invite','/api/post'].includes(url.pathname);
  const bucket = method === 'GET' ? 'browse' : creation ? 'create' : url.pathname === '/api/read' ? 'read' : 'write';
  await limitRequests(db,request,bucket);
  if (!token) await limitRequests(db,request,'guest');
  const data = method === 'POST' ? await requestData(request,url.pathname === '/api/profile' ? 250000 : 20000) : undefined;
  const removing = url.pathname === '/api/admin' && method === 'POST' && data.operation === 'remove-global';
  const room = removing ? 'global' : url.pathname === '/api/chat' ? (method === 'POST' ? data.room : url.searchParams.get('room')) : null;
  if (url.pathname === '/api/chat' && (typeof room !== 'string' || room.length > 64)) fail(404,'Chat room not found.');
  const cursor = removing ? data.position : room ? Number((method === 'POST' ? data.cursor : url.searchParams.get('after')) ?? 0) : 0;
  if (!Number.isSafeInteger(cursor) || cursor < 0) fail(400,'Refresh the room to see its messages.');
  let inviteToken;
  if (method === 'POST' && url.pathname === '/api/accept-invite') {
    if (typeof data.token !== 'string' || !/^[0-9a-f-]{36}$/.test(data.token)) fail(404,'Invalid invitation.');
    inviteToken = data.token;
  }
  let guestLimited = !token;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const context = await readState(db,token,undefined,room,cursor,inviteToken);
    const service = createService(context.state);
    const {user,session,signedIn,migrated} = service.authenticate(token,sessionCookieType(context,token,pages,accountCookie),legacyGuest,context.previous.has('session/' + token));
    if (session && !guestLimited && !migrated) {
      await limitRequests(db,request,'guest');
      guestLimited = true;
    }
    if (method === 'POST' && token && session && !migrated) fail(401,'Refresh the page to continue.');
    if (signedIn && method === 'POST' && url.pathname !== '/api/read' && !context.state.usernames.has(user.id)) {
      fail(403,'Choose a username before posting or editing.');
    }
    if (!signedIn && method === 'POST' && url.pathname === '/api/post') fail(401,'Sign in to publish your writing.');
    const result = url.pathname === '/api/notifications'
      ? notifications(context.state,user,signedIn,env,method,data)
      : url.pathname === '/api/admin'
      ? moderate(context.state,user,signedIn,env,method,data)
      : service.dispatch(user,method,url,data);
    if (method === 'POST' && result.changed) recordActivity(context.state,user,url.pathname.slice(5),data.id);
    if (result.body?.user) {
      accountBody(result.body,signedIn,env,context.state.posts);
    }
    if (!session && !result.changed && !context.previous.has('session/' + token)) return apiResponse(result);
    const [commit] = await writeState(db,context);
    if (commit.meta.changes === 1) return apiResponse(result,session && !pages ? guestCookies(session) : [],pages ? session : undefined);
  }
  fail(503,'Fidle is busy. Please try again.');
}

async function serve(request, env, execution) {
  const url = new URL(request.url);
  const api = url.pathname.startsWith('/api/');
  const fromPages = api && pagesRequest(request);
  if (fromPages && request.method === 'OPTIONS') {
    return new Response(null,{status:204,headers:{
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Authorization, Content-Type',
      'Access-Control-Max-Age':'600'
    }});
  }
  if (fromPages && request.method === 'POST' && url.pathname === '/api/pages/oauth') {
    return apiResponse(await beginPagesSignIn(request,env,tokenFrom(request).token));
  }
  if (fromPages && request.method === 'POST' && url.pathname === '/api/pages/exchange') {
    return apiResponse({status:204},[],await finishPagesSignIn(request,env));
  }
  if (request.method === 'POST' && api && !fromPages) {
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      fail(403,'Open Fidle to continue.');
    }
  }
  // The system sign-in tab and the app have separate cookie jars. Only the
  // originating app holds this proof. A callback link alone cannot sign in.
  if (!fromPages && request.method === 'POST' && url.pathname.startsWith('/api/android/')) {
    if (request.headers.get('Origin') !== url.origin) fail(403,'Open Fidle to continue.');
    if (url.pathname === '/api/android/oauth') {
      const verifier = randomKey();
      const result = await beginPagesSignIn(request,env,tokenFrom(request).token,verifier);
      return apiResponse(result,[sessionCookie('__Host-fidle-proof',verifier,600)]);
    }
    if (url.pathname === '/api/android/exchange') {
      const local = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      const proof = local ? 'fidle-proof' : '__Host-fidle-proof';
      const verifier = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + proof + '=([A-Za-z0-9_-]{43})(?:;|$)'))?.[1];
      if (!verifier) fail(401,'Sign in again on this device.');
      const token = await finishPagesSignIn(request,env,verifier);
      return apiResponse({status:204},[sessionCookie('__Host-fidle-proof','',0),sessionCookie('__Host-fidle-guest','',0),
        sessionCookie('fidle','',0),sessionCookie('__Host-fidle-account',token,2592000)]);
    }
  }
  if (url.pathname === '/api/push') return apiResponse(await handlePush(request,env,tokenFrom(request)));
  if (url.pathname === '/api/messages') {
    const result = await handleMessages(request,url,env,tokenFrom(request));
    if (result.delivery) {
      const delivery = notifyMessage(env,result.delivery).catch(() => {});
      if (execution?.waitUntil) execution.waitUntil(delivery);
      else await delivery;
    }
    return apiResponse(result);
  }
  if (url.pathname.startsWith('/api/auth/')) return handleAccount(request,url,env);
  if (url.pathname.startsWith('/api/')) return handleApi(request,url,env);
  if (url.pathname.startsWith('/auth/')) {
    return handleOAuth(request,url,env,(identity,attempt) => accountSession(request,env,'oauth',identity,attempt));
  }
  if (!['GET','HEAD'].includes(request.method)) fail(405,'Method not supported.');
  const head = request.method === 'HEAD';
  const photo = url.pathname.match(/^\/profile-photos\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.jpg$/);
  if (photo) {
    const row = await env.DB.prepare("SELECT value FROM fidle_records WHERE kind = 'photo' AND id = ?").bind(photo[1]).first();
    const record = row && JSON.parse(row.value);
    if (!record || record.version !== photo[2]) fail(404,'Photo not found.');
    const body = head ? null : Uint8Array.from(atob(record.data),character => character.charCodeAt(0));
    return new Response(body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
  }
  const name = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!Object.hasOwn(assets,name)) fail(404,'Page not found.');
  const [contentType,encoded] = assets[name];
  const body = head ? null : Uint8Array.from(atob(encoded),character => character.charCodeAt(0));
  return new Response(body,{headers:{'Content-Type':contentType,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
}

export default {
  async fetch(request,env,execution) {
    let response;
    try {
      response = await serve(request,env,execution);
    } catch (error) {
      const status = error.status || 500;
      if (status === 500) console.error(error.message);
      response = apiResponse({status,body:{error:error.status ? error.message : 'Something went wrong. Try again.'}});
      if (status === 429) response.headers.set('Retry-After','900');
    }
    if (new URL(request.url).pathname.startsWith('/api/')) {
      response.headers.append('Vary','Origin');
      if (pagesRequest(request)) {
        response.headers.set('Access-Control-Allow-Origin',pagesOrigin);
        response.headers.set('Access-Control-Expose-Headers',sessionHeader);
      }
    }
    response.headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'");
    response.headers.set('X-Frame-Options','DENY');
    response.headers.set('Referrer-Policy','no-referrer');
    response.headers.set('X-Content-Type-Options','nosniff');
    if (new URL(request.url).protocol === 'https:') response.headers.set('Strict-Transport-Security','max-age=31536000');
    return response;
  }
};
