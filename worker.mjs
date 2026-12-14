import {createService,fail,initialState,requestData} from './fidle.mjs';
import {checkPassword,createPassword,credentials,limitAuth} from './accounts.mjs';
import {handleOAuth,providers} from './oauth.mjs';
import assets from './site-assets.mjs';

const dictionaries = {user:'users',session:'sessions',chat:'chats'};
const collections = {post:'posts',space:'spaces',community:'communities',invite:'invites'};
const maxRetries = 8;

function apiResponse(result,cookies = []) {
  const headers = new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  for (const cookie of cookies) headers.append('Set-Cookie',cookie);
  if (result.status === 204) return new Response(null,{status:204,headers});
  headers.set('Content-Type','application/json; charset=utf-8');
  return new Response(JSON.stringify(result.body),{status:result.status ?? 200,headers});
}

function tokenFrom(request) {
  const header = request.headers.get('cookie') ?? '';
  const account = header.match(/(?:^|;\s*)__Host-fidle-account=([0-9a-f-]{36})(?:;|$)/)?.[1];
  const localAccount = new URL(request.url).hostname === 'localhost'
    ? header.match(/(?:^|;\s*)fidle-account=([0-9a-f-]{36})(?:;|$)/)?.[1] : null;
  return account ?? localAccount ?? header.match(/(?:^|;\s*)fidle=([0-9a-f-]{36})(?:;|$)/)?.[1];
}

function sessionCookie(name,value,maxAge) {
  return name + '=' + value + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Lax';
}

async function readState(db, token, accountId) {
  const [head, records] = await db.batch([
    db.prepare('SELECT revision FROM fidle_revision WHERE id = 1'),
    db.prepare(`SELECT kind,id,value FROM fidle_records
      WHERE kind NOT IN ('photo','session','account') OR (kind = 'session' AND id = ?)
        OR (kind = 'account' AND id = ?) ORDER BY rowid DESC`).bind(token ?? '',accountId ?? '')
  ]);
  const revision = head.results[0].revision;
  const state = revision === 0 ? initialState() : {users:{},sessions:{},chats:{},posts:[],spaces:[],communities:[],invites:[]};
  const previous = new Map();
  let account;
  for (const {kind,id,value} of records.results) {
    const item = JSON.parse(value);
    previous.set(kind + '/' + id,value);
    if (kind === 'account') account = item;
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

function writeState(db, {revision,state,previous,account,accountId}) {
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
    if (value !== previous.get(key)) statements.push(upsert.bind(kind,id,value,writeId));
    previous.delete(key);
  }

  for (const [id,user] of Object.entries(state.users)) {
    const {photo,...profile} = user;
    put('user',id,profile);
    if (photo) put('photo',id,{version:user.photoVersion,data:photo});
    else if (photo === '') statements.push(remove.bind('photo',id,writeId));
  }
  for (const kind of ['session','chat']) {
    for (const [id,value] of Object.entries(state[dictionaries[kind]])) put(kind,id,value);
  }
  for (const [kind,name] of Object.entries(collections)) {
    for (const item of state[name]) put(kind,kind === 'invite' ? item.token : item.id,item);
  }
  if (account) put('account',accountId,account);
  for (const key of previous.keys()) {
    const [kind,id] = key.split('/');
    statements.push(remove.bind(kind,id,writeId));
  }
  return db.batch(statements);
}

function accountBody(body,signedIn,env) {
  body.user.signedIn = signedIn;
  body.authProviders = providers(env);
  return body;
}

async function accountSession(request,env,action,identity) {
  const token = tokenFrom(request);
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const context = await readState(env.DB,token,identity?.id);
    const service = createService(context.state);
    let auth = service.authenticate(token);
    let cookies;
    let signedIn = true;
    if (action === 'signout') {
      if (token) delete context.state.sessions[token];
      if (!auth.session) auth = service.authenticate(undefined);
      cookies = [sessionCookie('__Host-fidle-account','',0),sessionCookie('fidle',auth.session,31536000)];
      signedIn = false;
    } else {
      if (action === 'signup' && context.account) fail(409,'That username is taken.');
      if (action === 'signin' && (!context.account || context.account.hash !== identity.hash)) fail(401,'Username or password is incorrect.');
      if (!context.account) {
        if (auth.signedIn) fail(409,'Sign out of this account before creating another.');
        if (identity.name) auth.user.name = identity.name;
        context.account = {userId:auth.user.id,...identity.password};
      }
      const user = context.state.users[context.account.userId];
      if (!user) fail(401,'Could not open that account.');
      const session = service.rotateSession(auth,token,user.id);
      auth = {user};
      cookies = [sessionCookie('fidle','',0),sessionCookie('__Host-fidle-account',session,2592000)];
    }
    const [commit] = await writeState(env.DB,context);
    if (commit.meta.changes === 1) return {body:accountBody(service.snapshot(auth.user),signedIn,env),cookies};
  }
  fail(503,'Fidle is busy. Please try again.');
}

async function handleAccount(request,url,env) {
  const action = url.pathname.slice('/api/auth/'.length);
  if (request.method !== 'POST' || !['signup','signin','signout'].includes(action)) fail(404,'Page not found.');
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) fail(403,'Open Fidle to continue.');
  const data = await requestData(request,4096);
  if (action === 'signout') {
    const result = await accountSession(request,env,action);
    return apiResponse(result,result.cookies);
  }
  await limitAuth(env.DB,request,action);
  const input = credentials(data,action === 'signup');
  const row = await env.DB.prepare("SELECT value FROM fidle_records WHERE kind = 'account' AND id = ?").bind(input.id).first();
  const account = row ? JSON.parse(row.value) : null;
  if (action === 'signin' && !checkPassword(input.password,account)) fail(401,'Username or password is incorrect.');
  if (action === 'signup' && account) fail(409,'That username is taken.');
  const identity = action === 'signup'
    ? {id:input.id,name:input.name,password:createPassword(input.password)}
    : {id:input.id,hash:account.hash};
  const result = await accountSession(request,env,action,identity);
  return apiResponse(result,result.cookies);
}

async function handleApi(request, url, env) {
  const db = env.DB;
  const token = tokenFrom(request);
  const method = request.method;
  const data = method === 'POST' ? await requestData(request,url.pathname === '/api/profile' ? 250000 : 20000) : undefined;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const context = await readState(db,token);
    const service = createService(context.state);
    const {user,session,signedIn} = service.authenticate(token);
    if (method === 'POST' && token && session) fail(401,'Refresh the page to continue.');
    const result = service.dispatch(user,method,url,data);
    if (result.body?.user) accountBody(result.body,signedIn,env);
    if (!session && !result.changed) return apiResponse(result);
    const [commit] = await writeState(db,context);
    if (commit.meta.changes === 1) return apiResponse(result,session ? [
      sessionCookie('__Host-fidle-account','',0),sessionCookie('fidle',session,31536000)
    ] : []);
  }
  fail(503,'Fidle is busy. Please try again.');
}

async function serve(request, env) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/auth/')) return handleAccount(request,url,env);
  if (url.pathname.startsWith('/api/')) return handleApi(request,url,env);
  if (url.pathname.startsWith('/auth/')) {
    return handleOAuth(request,url,env,async identity => (await accountSession(request,env,'oauth',identity)).cookies);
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
  async fetch(request,env) {
    try {
      return await serve(request,env);
    } catch (error) {
      const status = error.status || 500;
      if (status === 500) console.error(error.message);
      return apiResponse({status,body:{error:error.status ? error.message : 'Something went wrong. Try again.'}});
    }
  }
};
