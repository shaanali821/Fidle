import seed from './seed.js';
import recommendations from './recommendations.js';

const {recordReading,rankRecommendations} = recommendations;

export function initialState() {
  return {users:{}, sessions:{}, posts:structuredClone(seed.posts), spaces:structuredClone(seed.spaces),
    chats:structuredClone(seed.chats), communities:[], invites:[]};
}

export function fail(status, message) {
  throw Object.assign(new Error(message),{status});
}

export async function requestData(request, limit) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) fail(415,'Send JSON.');
  const reader = request.body?.getReader();
  if (!reader) fail(400,'Check your input.');
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = '';
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      fail(413,'That upload is too large.');
    }
    raw += decoder.decode(value,{stream:true});
  }
  try {
    const value = JSON.parse(raw + decoder.decode());
    if (value && !Array.isArray(value) && typeof value === 'object') return value;
  } catch {}
  fail(400,'Check your input.');
}

export function reservedUsername(username) {
  return seed.writers.some(writer => writer.handle === username);
}

export function createService(state) {
  function publicWriter(user) {
    const {id, name, handle, avatar, bio = '', poemTitle = '', poem = '', photoVersion} = user;
    const photoUrl = photoVersion ? '/profile-photos/' + id + '/' + photoVersion + '.jpg' : undefined;
    const username = state.usernames.get(id);
    return {id, name, handle:username ?? handle, canMessage:Boolean(username), avatar, bio, poemTitle, poem, photoUrl};
  }

  function memberCommunity(user, id) {
    return state.communities.find(community => community.id === id && community.members.includes(user.id));
  }

  function snapshot(user) {
    const users = Object.values(state.users);
    const followers = new Map();
    for (const writer of users) {
      for (const id of writer.following) followers.set(id,(followers.get(id) ?? 0)+1);
    }
    const writers = Object.fromEntries([...seed.writers, ...users].map(writer => [writer.id, {
      ...publicWriter(writer), followers:followers.get(writer.id) ?? 0, followingCount:writer.following?.length ?? 0,
      joinedSpaceIds:writer.joined ?? []
    }]));
    const communities = state.communities.filter(community => community.members.includes(user.id))
      .map(({id,name,description,ownerId,members}) => ({id,name,description,ownerId,count:members.length}));
    const allowed = new Set(communities.map(community => community.id));
    const posts = state.posts.filter(post => !post.communityId || allowed.has(post.communityId)).map(({likes, baseLikes, reports, ...post}) => ({
      ...post,
      spaceIds:post.spaceIds ?? (post.spaceId ? [post.spaceId] : []),
      suggestions:post.suggestions ?? [],
      likeCount:baseLikes+likes.length,
      liked:likes.includes(user.id)
    }));
    const spaces = state.spaces.map(space => ({
      ...space, count:space.count+Object.values(state.users).filter(writer => writer.joined.includes(space.id)).length
    }));
    const {joined,saved,following} = user;
    return {user:{...writers[user.id], username:state.usernames.get(user.id), joined,saved,following}, writers, posts, spaces, communities,
      recommendedPostIds:rankRecommendations(user,state.posts,users)};
  }

  function profilePhoto(value) {
    if (value === '') return '';
    if (typeof value !== 'string' || value.length > 240024 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      fail(400,'Choose a supported profile photo.');
    }
    const content = value.slice('data:image/jpeg;base64,'.length);
    let bytes;
    try { bytes = atob(content); } catch { fail(400,'Choose a supported profile photo.'); }
    if (bytes.length < 4 || bytes.charCodeAt(0) !== 255 || bytes.charCodeAt(1) !== 216 || bytes.charCodeAt(bytes.length - 2) !== 255 || bytes.charCodeAt(bytes.length - 1) !== 217 || btoa(bytes) !== content) {
      fail(400,'Choose a supported profile photo.');
    }
    return content;
  }

  function field(data, key, limit, required = true) {
    const value = typeof data[key] === 'string' ? data[key].trim() : '';
    if ((required && !value) || value.length > limit) fail(400, 'Check the length of your ' + key + '.');
    return value;
  }

  function toggle(list, value) {
    const index = list.indexOf(value);
    if (index >= 0) list.splice(index, 1);
    else list.push(value);
  }

  function chatMessages(user, room, after) {
    if (room !== 'global' && !state.spaces.some(space => space.id === room) && !memberCommunity(user,room)) fail(404,'Chat room not found.');
    const history = state.chats[room] ?? [];
    const cursor = Number(after ?? 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > (state.chatPage?.total ?? history.length)) fail(400,'Refresh the room to see its messages.');
    const page = state.chatPage ? history : history.slice(cursor,cursor+100);
    const messages = page.map(message => ({
      ...message,
      writer:publicWriter(state.users[message.userId] ?? seed.writers.find(writer => writer.id === message.userId))
    }));
    return {cursor, messages, moderationVersion:room === 'global' ? state.chatPage?.moderationVersion : undefined};
  }

  function sendMessage(user, data) {
    const result = chatMessages(user,data.room,data.cursor);
    if (data.room !== 'global' && !user.joined.includes(data.room) && !memberCommunity(user,data.room)) fail(403,'Join this space to send a message.');
    const message = {id:crypto.randomUUID(), userId:user.id, text:field(data,'text',1000), time:Date.now()};
    const position = state.chatPage?.total ?? state.chats[data.room]?.length ?? 0;
    if (state.chatPage) state.pendingMessage = {room:data.room,position,message};
    else (state.chats[data.room] ??= []).push(message);
    if (result.cursor + result.messages.length === position) result.messages.push({...message,writer:publicWriter(user)});
    return result;
  }

  const types = ['Poetry', 'Thought', 'Fiction', 'Prompt'];
  const actions = {
    post(user, data) {
      const selected = data.spaceIds === undefined ? (data.spaceId ? [data.spaceId] : []) : data.spaceIds;
      if (!Array.isArray(selected) || selected.some(id => !state.spaces.some(space => space.id === id))) fail(400,'Choose existing writing spaces.');
      const spaceIds = [...new Set(selected)];
      let communityId;
      if (data.communityId !== undefined) {
        const community = memberCommunity(user,data.communityId);
        if (!community) fail(404,'Community not found.');
        if (spaceIds.length) fail(400,'Community posts can only be shared inside that community.');
        communityId = community.id;
      }
      if (spaceIds.some(id => !user.joined.includes(id))) fail(403,'Join a writing space before sharing a post there.');
      if (!types.includes(data.type)) fail(400, 'Choose a writing type.');
      const title = field(data,'title',90,false);
      const text = field(data,'text',4000);
      state.posts.unshift({id:crypto.randomUUID(), userId:user.id, spaceIds, communityId, type:data.type, title, text, openToFeedback:data.openToFeedback === 'on', time:Date.now(), baseLikes:0, replies:[], suggestions:[], likes:[]});
    },
    community(user, data) {
      const name = field(data,'name',40);
      const description = field(data,'description',180);
      const id = crypto.randomUUID();
      state.communities.push({id,name,description,ownerId:user.id,members:[user.id]});
      return {communityId:id};
    },
    invite(user, data) {
      const community = memberCommunity(user,data.id);
      if (!community || community.ownerId !== user.id) fail(404,'Community not found.');
      const token = crypto.randomUUID();
      state.invites.push({token, communityId:community.id, expires:Date.now()+7*86400000});
      return {inviteToken:token};
    },
    'accept-invite'(user, data) {
      const index = state.invites.findIndex(invite => invite.token === data.token && (invite.expires ?? Date.UTC(2026,11,21)) > Date.now());
      if (index === -1) fail(404,'This invitation is invalid or has already been used.');
      const community = state.communities.find(item => item.id === state.invites[index].communityId);
      if (!community.members.includes(user.id)) {
        community.members.push(user.id);
        state.invites.splice(index,1);
      }
      return {communityId:community.id};
    },
    space(user, data) {
      const name = field(data,'name',40);
      const description = field(data,'description',180);
      if (state.spaces.some(space => space.name.toLowerCase() === name.toLowerCase())) fail(409,'A space with that name already exists.');
      const id = crypto.randomUUID();
      state.spaces.push({id, name, description, icon:'feather', color:'violet', count:0});
      user.joined.push(id);
    },
    join(user, data) {
      if (!state.spaces.some(space => space.id === data.id)) fail(404, 'Space not found.');
      toggle(user.joined,data.id);
    },
    follow(user, data) {
      if (data.id === user.id || !((typeof data.id === 'string' && Object.hasOwn(state.users,data.id)) || seed.writers.some(writer => writer.id === data.id))) fail(404, 'Writer not found.');
      toggle(user.following,data.id);
    },
    profile(user, data) {
      const name = field(data,'name',40);
      const updates = {name};
      if (Object.hasOwn(data,'bio')) updates.bio = field(data,'bio',240,false);
      if (Object.hasOwn(data,'poemTitle')) updates.poemTitle = field(data,'poemTitle',72,false);
      if (Object.hasOwn(data,'poem')) updates.poem = field(data,'poem',600,false);
      if (Object.hasOwn(data,'photo')) {
        updates.photo = profilePhoto(data.photo);
        updates.photoVersion = updates.photo ? crypto.randomUUID() : '';
      }
      Object.assign(user,updates);
    }
  };


  function authenticate(token,accountCookie = false,legacyGuest = false, legacyRecord = false) {
    let record = token ? state.sessions[token] : null;
    // Old guest sessions had no server expiry. Give returning writers a bounded upgrade window.
    if (typeof record === 'string' && legacyGuest && legacyRecord) {
      record = {userId:record,guest:true,expires:Date.UTC(2027,11,14)};
    }
    if (record?.expires > Date.now() && state.users[record.userId]) {
      const guest = record.guest === true;
      if (guest !== accountCookie && (!legacyGuest || legacyRecord)) {
        const user = state.users[record.userId];
        if (user.banned) fail(403,"This profile is banned.");
        if (!guest || !legacyGuest) return {user,signedIn:!guest};
        // Upgrade a returning guest to a host-only cookie and retire the old credential.
        delete state.sessions[token];
        const session = crypto.randomUUID();
        state.sessions[session] = {...record,expires:Date.now()+365*86400000};
        return {user,session,signedIn:false,migrated:true};
      }
    }
    if (record && record.expires <= Date.now()) delete state.sessions[token];
    const id = crypto.randomUUID();
    const session = crypto.randomUUID();
    const user = {id,name:'Guest Writer',handle:'writer-' + id.slice(0,8),avatar:'guest',joined:[],saved:[],following:[]};
    state.users[id] = user;
    state.sessions[session] = {userId:id,guest:true,expires:Date.now()+365*86400000};
    return {user,session,signedIn:false};
  }

  function rotateSession(auth,token,userId) {
    if (token) delete state.sessions[token];
    if (auth?.session) delete state.sessions[auth.session];
    const session = crypto.randomUUID();
    state.sessions[session] = {userId,expires:Date.now()+30*24*60*60*1000};
    return session;
  }

  function dispatch(user, method, url, data) {
    const action = url.pathname.slice(5);
    if (method === 'GET' && action === 'state') return {body:snapshot(user)};
    if (method === 'GET' && action === 'connections') {
      const id = url.searchParams.get('id');
      const writer = Object.hasOwn(state.users,id) ? state.users[id] : seed.writers.find(person => person.id === id);
      if (!writer) fail(404,'Writer not found.');
      const followers = Object.values(state.users).filter(person => person.following.includes(id)).map(person => person.id);
      return {body:{followers,following:writer.following ?? []}};
    }
    if (method === 'GET' && action === 'chat') return {body:chatMessages(user,url.searchParams.get('room'),url.searchParams.get('after'))};
    if (method !== 'POST') fail(404,'Page not found.');
    if (action === 'read') {
      const post = state.posts.find(item => item.id === data.id && !item.communityId);
      if (!post) fail(404,'Post not found.');
      if (!Number.isSafeInteger(data.activeMs) || data.activeMs < 0 || data.activeMs > 600000) fail(400,'Invalid reading time.');
      return {changed:post.userId !== user.id && recordReading(user,post,data.activeMs),status:204};
    }
    if (action === 'chat') return {changed:true,body:sendMessage(user,data)};
    if (Object.hasOwn(actions,action)) {
      const result = actions[action](user,data);
      return {changed:true,body:{...snapshot(user),...result}};
    }
    if (!['like','save','reply','suggestion','report'].includes(action)) fail(404,'Page not found.');
    const post = state.posts.find(item => item.id === data.id);
    if (!post || (post.communityId && !memberCommunity(user,post.communityId))) fail(404,'Post not found.');
    if (action === 'report') {
      const reason = field(data,'reason',80);
      const note = field(data,'note',400,false);
      const reports = post.reports ??= [];
      const prior = reports.find(r => r.writer === user.id);
      const report = {id:crypto.randomUUID(),writer:user.id,reason,note,time:Date.now()};
      if (prior) Object.assign(prior,report);
      else reports.push(report);
    }
    if (action === 'save' && post.communityId) fail(400,'This post is available inside its community.');
    if (action === 'like') toggle(post.likes,user.id);
    if (action === 'save') toggle(user.saved,post.id);
    if (action === 'reply') post.replies.push({id:crypto.randomUUID(),userId:user.id,text:field(data,'text',1000),time:Date.now()});
    if (action === 'suggestion') (post.suggestions ??= []).push({id:crypto.randomUUID(),userId:user.id,text:field(data,'text',1000),time:Date.now()});
    return {changed:true,body:snapshot(user)};
  }

  return {authenticate,dispatch,rotateSession,snapshot};
}
