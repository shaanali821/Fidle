import {createService,fail,initialState,requestData} from './fidle.mjs';
import assets from './site-assets.mjs';

const dictionaries = {user:'users',session:'sessions',chat:'chats'};
const collections = {post:'posts',space:'spaces',community:'communities',invite:'invites'};
const maxRetries = 8;

function apiResponse(result, session) {
  const headers = new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if (session) headers.set('Set-Cookie','fidle=' + session + '; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax');
  if (result.status === 204) return new Response(null,{status:204,headers});
  headers.set('Content-Type','application/json; charset=utf-8');
  return new Response(JSON.stringify(result.body),{status:result.status ?? 200,headers});
}

function tokenFrom(request) {
  return (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)fidle=([0-9a-f-]{36})(?:;|$)/)?.[1];
}

async function readState(db, token) {
  const [head, records] = await db.batch([
    db.prepare('SELECT revision FROM fidle_revision WHERE id = 1'),
    db.prepare(`SELECT kind,id,value FROM fidle_records
      WHERE kind NOT IN ('photo','session') OR (kind = 'session' AND id = ?) ORDER BY rowid DESC`).bind(token ?? '')
  ]);
  const revision = head.results[0].revision;
  const state = revision === 0 ? initialState() : {users:{},sessions:{},chats:{},posts:[],spaces:[],communities:[],invites:[]};
  const previous = new Map();
  for (const {kind,id,value} of records.results) {
    const item = JSON.parse(value);
    previous.set(kind + '/' + id,value);
    if (Object.hasOwn(dictionaries,kind)) state[dictionaries[kind]][id] = item;
    else state[collections[kind]].push(item);
  }
  state.posts.sort((a,b) => b.time-a.time);
  if (revision > 0) {
    state.spaces.reverse();
    state.communities.reverse();
  }
  return {revision,state,previous};
}

function writeState(db, {revision,state,previous}) {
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
  for (const key of previous.keys()) {
    const [kind,id] = key.split('/');
    statements.push(remove.bind(kind,id,writeId));
  }
  return db.batch(statements);
}

async function handleApi(request, url, db) {
  const token = tokenFrom(request);
  const method = request.method;
  const data = method === 'POST' ? await requestData(request,url.pathname === '/api/profile' ? 250000 : 20000) : undefined;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const context = await readState(db,token);
    const service = createService(context.state);
    const {user,session} = service.authenticate(token);
    const result = service.dispatch(user,method,url,data);
    if (!session && !result.changed) return apiResponse(result);
    const [commit] = await writeState(db,context);
    if (commit.meta.changes === 1) return apiResponse(result,session);
  }
  fail(503,'Fidle is busy. Please try again.');
}

async function serve(request, env) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) return handleApi(request,url,env.DB);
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
