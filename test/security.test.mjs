import test from 'node:test';
import {sessionKey} from '../accounts.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';

test('sessions, community privacy, invitations, chat upgrades and request limits',async t => {
  const dir = await mkdtemp(join(tmpdir(),'fidle-test-'));
  const child = spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',FIDLE_DATA_DIR:dir,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-only'},stdio:['ignore','pipe','inherit']});
  const closed = once(child,'exit');
  t.after(async () => {child.kill(); await closed; await rm(dir,{recursive:true,force:true});});
  const lines = createInterface({input:child.stdout});
  const [line] = await once(lines,'line');
  const origin = 'http://127.0.0.1:' + line.match(/port (\d+)/)[1];
  const db = new DatabaseSync(join(dir,'fidle.sqlite'));
  t.after(() => db.close());

  function client() {
    const cookies = new Map();
    return {cookies,async api(path,body,headers = {}) {
      const response = await fetch(origin+'/api/'+path,{
        method:body === undefined ? 'GET' : 'POST',
        headers:{cookie:Array.from(cookies,([k,v]) => k+'='+v).join('; '),'Content-Type':'application/json',...headers},
        body:JSON.stringify(body)
      });
      for (const header of response.headers.getSetCookie()) {
        const [name,value] = header.split(';')[0].split('=');
        if (value) cookies.set(name,value);
        else cookies.delete(name);
      }
      return {status:response.status,body:response.status === 204 ? null : await response.json(),headers:response.headers};
    }};
  }

  const owner = client(), member = client(), visitor = client();
  const first = await owner.api('state');
  assert.equal(first.status,200);
  assert.ok(first.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  const originalId = first.body.user.id;
  const oldGuest = owner.cookies.get('fidle-guest');
  assert.ok(oldGuest);
  const saved = db.prepare("SELECT id FROM fidle_records WHERE kind='session'").get();
  assert.match(saved.id,/^sha256:/);
  assert.notEqual(saved.id,oldGuest);

  // Model a returning visitor whose profile and room history predate this release.
  const legacy = crypto.randomUUID();
  db.prepare("UPDATE fidle_records SET id=?,value=? WHERE kind='session' AND id=?").run(legacy,JSON.stringify(originalId),saved.id);
  owner.cookies.clear();
  owner.cookies.set('fidle',legacy);
  assert.equal((await owner.api('state')).body.user.id,originalId);
  assert.ok(owner.cookies.has('fidle-guest') && !owner.cookies.has('fidle'));
  assert.equal(db.prepare("SELECT id FROM fidle_records WHERE id=?").get(legacy),undefined);
  const username = 'testwriter', password = crypto.randomUUID();
  const signup = await owner.api('auth/signup',{name:'Writer',username,password});
  assert.equal(signup.body.user.id,originalId);
  assert.equal(signup.body.user.signedIn,true);
  const sessionToken = owner.cookies.get('fidle-account');
  const community = (await owner.api('community',{name:'Workshop',description:'Private writing'})).body.communityId;
  assert.ok(community);
  const post = await owner.api('post',{communityId:community,type:'Poetry',text:'A private draft'});
  const postId = post.body.posts[0].id;
  const outsider = await visitor.api('state');
  assert.ok(!outsider.body.posts.some(p => p.id === postId));
  assert.ok(!outsider.body.recommendedPostIds.includes(postId));
  assert.ok(!outsider.body.communities.some(g => g.id === community));
  assert.equal((await visitor.api('chat?room='+community)).status,404);
  assert.equal((await visitor.api('reply',{id:postId,text:'hello'})).status,404);
  assert.equal((await visitor.api('invite',{id:community})).status,404);
  const invitation = (await owner.api('invite',{id:community})).body.inviteToken;
  assert.ok(invitation);
  const storedInvitation = db.prepare("SELECT id,value FROM fidle_records WHERE kind='invite'").get();
  assert.ok(!JSON.stringify(storedInvitation).includes(invitation));
  assert.equal((await member.api('accept-invite',{token:invitation})).body.communityId,community);
  assert.equal((await visitor.api('accept-invite',{token:invitation})).status,404);
  const expired = (await owner.api('invite',{id:community})).body.inviteToken;
  db.prepare("UPDATE fidle_records SET value=json_set(value,'$.expires',0) WHERE kind='invite' AND id=?").run(await sessionKey(expired));
  assert.equal((await visitor.api('accept-invite',{token:expired})).status,404);

  const oldMessages = Array.from({length:103},(_,i) => ({id:String(i),userId:originalId,text:'Earlier message '+i,time:1}));
  db.prepare("INSERT INTO fidle_records(kind,id,value) VALUES('chat',?,?)").run(community,JSON.stringify(oldMessages));
  assert.equal((await member.api('chat?room='+community)).body.messages.length,100);
  const chat = await member.api('chat',{room:community,cursor:100,text:'New message'});
  assert.equal(chat.body.messages.length,4);
  assert.deepEqual((await owner.api('chat?room='+community+'&after=100')).body.messages.map(m=>m.text),chat.body.messages.map(m=>m.text));
  assert.equal((await owner.api('profile',{name:'Changed'},{Origin:'https://other.example'})).status,403);
  assert.equal((await owner.api('state')).body.user.name,'Writer');
  assert.equal((await owner.api('auth/signout',{})).body.user.signedIn,false);
  assert.ok(!owner.cookies.has('fidle-account'));
  const retired = client(); retired.cookies.set('fidle-account',sessionToken);
  assert.equal((await retired.api('state')).body.user.signedIn,false);
  assert.equal((await owner.api('auth/signin',{username,password})).body.user.id,originalId);

  // Use a filled counter to check throttling without sending a burst of requests.
  db.prepare("UPDATE fidle_auth_limits SET attempts=30 WHERE bucket LIKE 'create:%'").run();
  const limited = await owner.api('post',{type:'Thought',text:'Another draft'});
  assert.equal(limited.status,429);
  assert.ok(limited.headers.get('retry-after'));
  const oauth = await fetch(origin+'/auth/google/start',{redirect:'manual'});
  assert.equal(oauth.status,303);
  const provider = new URL(oauth.headers.get('location'));
  assert.equal(provider.origin,'https://accounts.google.com');
  assert.equal(provider.searchParams.get('code_challenge_method'),'S256');
  assert.equal(provider.searchParams.get('redirect_uri'),origin+'/auth/google/return');
  const abandoned = await fetch(origin+'/auth/google/return',{redirect:'manual'});
  assert.equal(abandoned.headers.get('location'),'/?auth=expired#signin');
  const page = await (await fetch(origin)).text();
  assert.match(page,/<script defer src="\/app.js">/);
});
