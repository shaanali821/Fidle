import {fail} from './fidle.mjs';
import {isOwner} from './moderation.mjs';

// Store references only. Recheck visibility and resolve the text when the inbox opens.
export function recordActivity(state,actor,kind,postId) {
  if (!['like','reply','suggestion'].includes(kind)) return;
  const post = state.posts.find(p => p.id === postId);
  const writer = post && state.users[post.userId];
  if (!writer || writer.id === actor.id) return;
  if (kind === 'like') {
    writer.activity = (writer.activity || []).filter(a =>
      a.kind !== 'like' || a.postId !== postId || a.actor !== actor.id);
    if (!post.likes.includes(actor.id)) return;
  }
  const comment = kind === 'like' ? null : post[kind === 'reply' ? 'replies' : 'suggestions'].at(-1);
  const entry = {kind,postId,actor:actor.id,id:comment?.id || crypto.randomUUID(),time:Date.now()};
  writer.activity = [entry,...(writer.activity || [])].slice(0,100);
}

export function notifications(state,user,signedIn,env,method,data) {
  const username = state.usernames.get(user.id);
  if (!signedIn || !username) fail(403,'Sign in to view notifications.');
  const posts = new Map(state.posts.map(p => [p.id,p]));
  const groups = new Set(state.communities.filter(g => g.members.includes(user.id)).map(g => g.id));
  const items = [];
  const title = p => p.title || p.text.slice(0,75);
  for (const entry of user.activity || []) {
    const post = posts.get(entry.postId);
    if (!post || post.userId !== user.id || (post.communityId && !groups.has(post.communityId))) continue;
    const actor = state.users[entry.actor];
    if (!actor) continue;
    const comment = (entry.kind === 'reply' ? post.replies : post.suggestions)?.find(c => c.id === entry.id);
    items.push({...entry,author:actor.name,title:title(post),preview:comment?.text.slice(0,150)});
  }
  if (isOwner({id:user.id,username},signedIn,env)) {
    for (const post of posts.values()) for (const report of post.reports || []) {
      items.push({kind:'report',id:report.id,postId:post.id,time:report.time,title:title(post),preview:report.reason});
    }
  }
  items.sort((a,b)=>b.time-a.time);
  const seen = new Set(user.seenActivity || []);
  const changed = method === 'POST';
  if (changed) {
    if (!Array.isArray(data.ids)) fail(400,'Select notifications.');
    for (const id of data.ids) seen.add(id);
    user.seenActivity = items.filter(item => seen.has(item.id)).map(item => item.id);
  }
  for (const item of items) item.read = seen.has(item.id);
  return {body:{items},changed};
}
