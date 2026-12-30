import {fail} from './fidle.mjs';

export function isOwner(user,signedIn,env) {
  return Boolean(signedIn && user.username && user.id && user.id === env.FIDLE_OWNER_ID);
}

export function moderate(state,actor,signedIn,env,method,data) {
  const accounts = state.usernames;
  if (!isOwner({id:actor.id,username:accounts.get(actor.id)},signedIn,env)) fail(403,'Owner access required.');
  if (method === 'POST') {
    const {id,operation} = data;
    if (typeof id !== 'string') fail(400,'Choose a post or writer.');
    if (operation === 'remove-global') {
      const position = data.position;
      const message = state.chats.global?.[position - (state.chatPage?.cursor ?? 0)];
      if (!message || message.id !== id || message.removed) fail(404,'Message no longer available.');
      message.text = '';
      message.removed = true;
      state.redaction = {position,message};
      return {changed:true,body:{removed:true}};
    }
    if (operation === 'delete') {
      const index = state.posts.findIndex(post => post.id === id);
      if (index < 0) fail(404,'Post already removed.');
      state.posts.splice(index,1);
      for (const writer of Object.values(state.users)) writer.saved = writer.saved.filter(saved => saved !== id);
    } else if (operation === 'resolve') {
      const post = state.posts.find(p => p.reports?.some(r => r.id === id));
      if (!post) fail(404,'Report already resolved.');
      post.reports = post.reports.filter(r => r.id !== id);
    } else if (operation === 'ban' || operation === 'unban') {
      if (id === actor.id) fail(403,'You cannot ban the owner.');
      if (!Object.hasOwn(state.users,id)) fail(404,'Writer not found.');
      state.users[id].banned = operation === 'ban';
    } else fail(400,'Unknown moderation action.');
  }
  const writers = Object.values(state.users).map(({id,name,handle,banned}) => ({
    id,name,handle:accounts.get(id) || handle,registered:accounts.has(id),banned:Boolean(banned)
  }));
  const posts = state.posts.map(({id,userId,title,text,communityId,reports=[]}) => ({id,userId,title,text,reports,group:Boolean(communityId)}));
  return {body:{writers,posts},changed:method === 'POST'};
}
