const bell = document.querySelector('#bell');
let bellUser, alerts = [], bellRequest = 0;
const paths = {
  bell:'<path d="M5 9a7 7 0 0 1 14 0c0 6 2 6 2 8H3c0-2 2-2 2-8ZM10 21a3 3 0 0 0 4 0"/>',
  flag:'<path d="M5 21V4c5-5 9 4 15-1v11c-6 5-10-4-15 1"/>' ,
  feather:'<path d="M20.2 3.8a5.6 5.6 0 0 1 0 7.9L12 20H4v-8l8.3-8.2a5.6 5.6 0 0 1 7.9 0Z"/><path d="M16 8 2 22m7-7h8"/>',
  inbox:'<path d="M20 11.5a7.8 7.8 0 0 1-8 7.5H5l1.4-3.8A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 10h6m-6 3h4"/>',
  back:'<path d="M19 12H5m7 7-7-7 7-7"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  home:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-3v-7H8v7H5a2 2 0 0 1-2-2z"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m19 0v-2a4 4 0 0 0-3-3.9M16 3.3a4 4 0 0 1 0 7.5"/><circle cx="9.5" cy="7" r="4"/>',
  bookmark:'<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
  moon:'<path d="M20.8 13.3A9 9 0 0 1 10.7 3.2 9 9 0 1 0 20.8 13.3Z"/>',
  book:'<path d="M12 6c-2-2-5-3-9-2v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2Zm0 0v15"/>',
  sparkles:'<path d="M9.5 2 11 7l5 1.5L11 10l-1.5 5L8 10 3 8.5 8 7Zm9 10 1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1ZM5 15v6m-3-3h6"/>',
  heart:'<path d="M20.8 5.5a5 5 0 0 0-7.1 0L12 7.2l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.4a5 5 0 0 0 0-7.1z"/>',
  comment:'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
  share:'<path d="M12 16V3m-4 4 4-4 4 4M5 13v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>',
  edit:'<path d="m15 5 4 4M4 20l4.5-1L20 7.5a2.8 2.8 0 0 0-4-4L4.5 15Z"/>',
  idea:'<path d="M9 18h6m-5 4h4m-2-20a6 6 0 0 0-3.7 10.7c.7.6.7 1.3.7 2.3h6c0-1 0-1.7.7-2.3A6 6 0 0 0 12 2Z"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>',
  send:'<path d="m22 2-7 20-4-9-9-4Zm0 0L11 13"/>'
};

const main = document.querySelector('#main');
const nav = document.querySelector('#navigation');
const discover = document.querySelector('#discover');
const dialog = document.querySelector('#dialog');
const search = document.querySelector('#search');
const profileButton = document.querySelector('#profile-button');
const signInLink = document.querySelector('#sign-in-link');
const dailyPrompt = 'Write about a place you’ve never been, but somehow miss.';
const types = {Poetry:'pink', Thought:'violet', Fiction:'peach', Prompt:'green'};
const number = new Intl.NumberFormat();
let state;
let tab = 'For you';
let sort = 'Latest';
let forYouSort = 'Recommended';
let profileFilter = 'All';
let toastTimer;
let mutating = false;
let revision = 0;

const escape = (value = '') => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const icon = (name, className = '') => '<svg class="' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
const locationRoute = () => location.hash.slice(1) || 'home';
const spaceLink = space => '#space/' + space.id;
const communityLink = community => '#community/' + community.id;
const getCommunity = id => state.communities.find(community => community.id === id);
const writerLink = writer => '#writer/' + writer.id;
const getSpace = id => state.spaces.find(space => space.id === id);
const joinedSpaces = () => state.spaces.filter(space => state.user.joined.includes(space.id));
const spaceIcon = space => '<span class="space-icon ' + space.color + '">' + icon(space.icon) + '</span>';

function avatar(writer, size = '') {
  const url = (writer.photoUrl && new URL(writer.photoUrl,fidleConnection.origin).href) || (writer.avatar !== 'guest' ? './assets/' + writer.avatar + '.jpg' : '');
  if (url) return '<img class="avatar ' + size + '" src="' + escape(url) + '" alt="" width="38" height="38">';
  const initials = writer.name.split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return '<span class="avatar ' + size + '" aria-hidden="true">' + escape(initials) + '</span>';
}

function relativeTime(time) {
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + 'h ago';
  const days = Math.floor(hours / 24);
  if (days < 7) return days + 'd ago';
  return new Date(time).toLocaleDateString(undefined,{month:'short',day:'numeric',year:days > 365 ? 'numeric' : undefined});
}

function action(label, name, {id = '', pressed, className = '', glyph = ''} = {}) {
  return '<button type="button" class="' + className + '" data-action="' + name + '" data-id="' + id + '"' + (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + '>' + (glyph ? icon(glyph) : '') + escape(label) + '</button>';
}

function navLink(label, href, glyph, current, isSpace = false) {
  return '<a class="nav-link' + (isSpace ? ' nav-space' : '') + '" href="' + href + '"' + (current === href.slice(1) ? ' aria-current="page"' : '') + '>' + glyph + '<span>' + escape(label) + '</span></a>';
}

function renderNav(route) {
  const destinations = [['Home','home','home'],['Community','community','comment'],['My Spaces','spaces','users'],['Convo','messages','inbox'],['Saved','saved','bookmark']];
  let active = route.split('/')[0];
  if (active === 'invite') active = 'community';
  if (active === 'space' || active === 'explore') active = 'spaces';
  if (!nav.childElementCount) {
    nav.innerHTML = destinations.map(([label,id,glyph]) => navLink(label,'#'+id,icon(glyph),active)).join('');
  } else {
    for (const link of nav.children) {
      if (link.hash === '#' + active) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
  const inbox = document.querySelector('.mobile-inbox');
  if (active === 'messages') inbox.setAttribute('aria-current','page');
  else inbox.removeAttribute('aria-current');
}

function latestInSpace(space) {
  return state.posts.find(post => !post.communityId && post.spaceIds.includes(space.id));
}

function joinedSpaceRow(space) {
  const latest = latestInSpace(space);
  const detail = latest ? 'Latest · ' + (latest.title || latest.text.split('\n')[0]) : 'No posts yet';
  return '<a class="space-item" href="' + spaceLink(space) + '">' + spaceIcon(space)
    + '<span class="row-info"><span class="row-name">' + escape(space.name) + '</span><span class="row-detail">' + escape(detail) + '</span></span>'
    + icon('chevron','row-arrow') + '</a>';
}

function follow(writer) {
  const following = state.user.following.includes(writer.id);
  return writer.id === state.user.id ? '' : action(following ? 'Following' : 'Follow','follow',{id:writer.id,pressed:following,className:'button outline'});
}

function writerRow(writer) {
  return '<div class="writer-item"><button type="button" data-action="writer" data-id="' + writer.id + '">' + avatar(writer,'small')
    + '<span class="row-info"><span class="row-name">' + escape(writer.name) + '</span><span class="row-detail">@' + escape(writer.handle) + '</span></span></button>'
    + follow(writer) + '</div>';
}

function renderDiscover() {
  const spaces = joinedSpaces();
  discover.innerHTML = '<section class="panel" aria-labelledby="joined-title"><div class="panel-head"><h2 id="joined-title">My Spaces</h2>'
    + '<a class="panel-link" href="#spaces">View all</a></div>'
    + (spaces.length ? spaces.map(joinedSpaceRow).join('') : '<p class="joined-empty">Join a public writing space to follow its latest posts.</p>') + '<div class="panel-head"><a class="panel-link" href="#explore">Explore Spaces</a><a class="panel-link" href="#messages">Convo</a></div></section>';
}

function postAction(post, name, glyph, label, content = '', pressed) {
  return '<button type="button" data-action="' + name + '" data-id="' + post.id + '" aria-label="' + label + '"'
    + (name === 'save' ? ' class="bookmark"' : '') + (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + '>'
    + icon(glyph) + content + '</button>';
}

const samplePosts = new Set(['small-things','first-coffee','lost-and-found','pocket']);
const postDate = post => samplePosts.has(post.id) ? 'Sample writing' : '<time datetime="' + new Date(post.time).toISOString() + '">' + escape(relativeTime(post.time)) + '</time>';

function renderPost(post) {
  const writer = state.writers[post.userId];
  const spaces = post.spaceIds.map(getSpace).filter(Boolean);
  const locations = post.communityId
    ? '<a class="text-link" href="' + communityLink(getCommunity(post.communityId)) + '">' + escape(getCommunity(post.communityId).name) + '</a><span aria-hidden="true">·</span>'
    : spaces.map(space => '<a class="text-link" href="' + spaceLink(space) + '">' + escape(space.name) + '</a><span aria-hidden="true">·</span>').join('');
  const saved = state.user.saved.includes(post.id);
  return '<article class="post" id="post-' + post.id + '"><header class="post-head">' + avatar(writer)
    + '<div class="author-text"><a class="author-name" href="' + writerLink(writer) + '">' + escape(writer.name) + '</a><div class="post-meta">' + locations
    + postDate(post) + '</div></div><span class="tag ' + types[post.type] + '">' + post.type + '</span>'
    + '<button class="icon-button report-flag" title="Report post" aria-label="Report post" data-action="report" data-id="' + post.id + '">' + icon('flag') + '</button></header>'
    + (post.openToFeedback ? '<p class="feedback-badge">Open to feedback</p>' : '')
    + '<div class="post-content"' + (!post.communityId && post.userId !== state.user.id ? ' data-reading-post="' + post.id + '"' : '') + '>'
    + (post.title ? '<h2 class="post-title">' + escape(post.title) + '</h2>' : '') + '<p class="post-copy ' + post.type.toLowerCase() + '">' + escape(post.text) + '</p></div>'
    + '<footer class="post-actions">' + postAction(post,'like','heart','Like this post',number.format(post.likeCount),post.liked)
    + postAction(post,'replies','comment','Read or write replies',String(post.replies.length))
    + postAction(post,'suggestions','idea','Suggestions','<span>Suggestions' + (post.suggestions.length ? ' · ' + number.format(post.suggestions.length) : '') + '</span>')
    + postAction(post,'share','share','Copy post link')
    + (post.communityId && post.userId === state.user.id ? postAction(post,'public-copy','edit','Prepare a public copy','Prepare a public copy') : '')
    + (post.communityId ? '' : postAction(post,'save','bookmark','Save this post','',saved)) + '</footer></article>';
}

function postList(posts, fallback = 'New writing will appear here.', heading = 'It’s quiet here', order = sort) {
  const sorted = order === 'Recommended' ? posts : [...posts].sort((a,b) => order === 'Most liked' ? b.likeCount-a.likeCount || b.time-a.time : b.time-a.time);
  return sorted.length ? sorted.map(renderPost).join('') : empty(heading,fallback);
}

function empty(heading, message) {
  return '<section class="empty"><h2>' + escape(heading) + '</h2><p>' + escape(message) + '</p></section>';
}

function sortControl(forYou = false) {
  const options = forYou ? ['Recommended','Latest','Most liked'] : ['Latest','Most liked'];
  const selected = forYou ? forYouSort : sort;
  return '<select class="sort" id="sort" aria-label="Sort posts">' + options.map(option => '<option' + (selected === option ? ' selected' : '') + '>' + option + '</option>').join('') + '</select>';
}

function quickCompose(spaceId = '') {
  return '<div class="quick-compose">' + avatar(state.user) + '<button type="button" data-action="compose" data-id="' + spaceId + '">What’s on your mind?' + icon('edit') + '</button></div>';
}

function home() {
  const forYou = tab === 'For you';
  const feedback = tab === 'Feedback';
  let posts = state.posts.filter(post => !post.communityId && (feedback ? post.openToFeedback : forYou || state.user.following.includes(post.userId)));
  const order = forYou ? forYouSort : sort;
  if (order === 'Recommended' && state.recommendedPostIds) {
    const byId = new Map(posts.map(post => [post.id,post]));
    posts = state.recommendedPostIds.map(id => byId.get(id)).filter(Boolean);
  }
  const message = feedback ? 'Writers who ask for feedback will appear here.' : forYou ? 'New writing will appear here.' : 'Follow a writer to see their posts here.';
  return '<section class="hero"><div class="hero-art" aria-hidden="true"></div><div class="hero-content"><h1>A little space<br>for <em>big feelings.</em></h1>'
    + '<p>A cozy corner for poems, little stories, and whatever’s on your mind.</p>'
    + '<div class="hero-choices">' + action('Start writing','compose',{className:'button primary',glyph:'feather'})
    + '<a class="button subtle" href="#explore">Find something to read</a></div></div></section>'
    + '<div class="feed-head"><div class="tabs" role="group" aria-label="Filter feed">'
    + ['For you','Following','Feedback'].map(label => action(label,'tab',{id:label,pressed:tab === label,className:'tab'})).join('') + '</div>'
    + sortControl(forYou) + '</div>' + quickCompose() + postList(posts,message,undefined,order);
}

function mySpacesPage() {
  const spaces = joinedSpaces().sort((a,b) => (latestInSpace(b)?.time || 0) - (latestInSpace(a)?.time || 0));
  return '<div class="feed-head"><h1 class="section-title">My Spaces</h1><a class="button subtle" href="#messages">' + icon('inbox') + ' Convo</a></div><p class="section-note">The latest writing in the public spaces you’ve joined.</p>'
    + (spaces.length ? '<div class="panel library-list">' + spaces.map(joinedSpaceRow).join('') + '</div>'
      : '<div class="empty"><h2>Your reading list starts here</h2><p>Join a writing space to come back to it here.</p></div>') + explorePage();
}

function explorePage() {
  const publicPosts = state.posts.filter(post => !post.communityId);
  const authors = [...new Set(publicPosts.map(post => post.userId))].filter(id => id !== state.user.id);
  const prompt = '<section class="prompt"><h2 class="prompt-label">' + icon('sparkles') + ' Writing prompt</h2><p>“' + dailyPrompt + '”</p>'
    + action('Try this prompt','prompt',{className:'panel-link',glyph:'edit'}) + '</section>';
  const cards = state.spaces.filter(space => !state.user.joined.includes(space.id)).map(space => '<a class="panel space-card" href="' + spaceLink(space) + '">' + spaceIcon(space)
    + '<h3 class="text-link">' + escape(space.name) + '</h3><p>' + escape(space.description) + '</p>'
    + '<span class="button subtle">Visit space ' + icon('arrow') + '</span></a>').join('');
  return '<div class="feed-head" id="explore-spaces"><h2>Explore Spaces</h2>'
    + action('Create a space','create-space',{className:'button subtle',glyph:'plus'}) + '</div><div class="space-grid">' + (cards || '<p>You’ve joined all available spaces.</p>') + '</div>' + prompt
    + '<section class="panel explore-writers"><h2>Discover writers</h2>' + authors.map(id => writerRow(state.writers[id])).join('') + '</section>';
}

function communityIndex() {
  const cards = state.communities.map(group => '<a class="panel space-card" href="' + communityLink(group) + '"><span class="space-icon violet">' + icon('users')
    + '</span><h3>' + escape(group.name) + '</h3><p>' + escape(group.description) + '</p><span class="row-detail">Private · ' + number.format(group.count)
    + (group.count === 1 ? ' member' : ' members') + '</span></a>').join('');
  return '<div class="index-head"><h1 class="section-title">Community</h1>' + action('Create community','create-community',{className:'button primary',glyph:'plus'})
    + '</div><h2 class="directory-heading">My private groups</h2>' + (cards ? '<div class="space-grid">' + (cards || '<p>You’ve joined all available spaces.</p>') + '</div>' + prompt : empty('Start a private writing group','Invite people to share drafts and chat. You can also join a group through an invitation.'))
    + '<a class="panel lobby-link" href="#community/global"><span class="space-icon green">' + icon('globe') + '</span><span><strong>Global chat</strong><small>Public lobby · Open to everyone</small></span>' + icon('chevron') + '</a>';
}

function spacePage(space) {
  const joined = state.user.joined.includes(space.id);
  return '<section class="hero hero-simple">' + spaceIcon(space) + '<h1>' + escape(space.name) + '</h1><p>' + escape(space.description)
    + '</p><p>' + number.format(space.count) + ' members</p>' + action(joined ? 'Joined' : 'Join space','join',{id:space.id,pressed:joined,className:'button primary',glyph:joined ? '' : 'plus'})
    + ' <a class="button subtle" href="' + spaceLink(space) + '/chat">Space chat</a></section><div class="feed-head"><h2>Writing</h2>' + sortControl() + '</div>'
    + (joined ? quickCompose(space.id) : '') + postList(state.posts.filter(post => post.spaceIds.includes(space.id)),'Be the first to share some writing.');
}

function roomChannels(link, chatting, label) {
  return '<nav class="tabs space-channels" aria-label="' + label + '">'
    + '<a class="tab" href="' + link + '"' + (chatting ? '' : ' aria-current="page"') + '>Posts</a>'
    + '<a class="tab" href="' + link + '/chat"' + (chatting ? ' aria-current="page"' : '') + '>Chat</a></nav>';
}

function communityPage({space,community,chatting}) {
  const room = community?.id ?? space?.id ?? 'global';
  const joined = !space || state.user.joined.includes(room);
  const roomIcon = space ? spaceIcon(space) : '<span class="space-icon violet">' + icon(community ? 'users' : 'globe') + '</span>';
  const title = community?.name ?? space?.name ?? 'Global chat';
  const description = community?.description ?? space?.description ?? 'Meet other writers and talk about what you’re reading or making.';
  const current = locationRoute();
  const communities = state.communities.map(item => navLink(item.name,communityLink(item),icon('users'),current.replace(/\/chat$/,''))).join('');
  const communityOptions = state.communities.map(item => '<option value="' + communityLink(item) + '"' + (item.id === room ? ' selected' : '') + '>' + escape(item.name) + '</option>').join('');
  const membership = community ? '<div class="community-members"><span>Private · ' + number.format(community.count) + (community.count === 1 ? ' member' : ' members') + '</span>'
    + (community.ownerId === state.user.id ? action('Invite someone','invite',{id:room,className:'button outline',glyph:'plus'}) : '') + '</div>' : '';
  const channels = community ? roomChannels(communityLink(community),chatting,'Community channels')
    : space ? roomChannels(spaceLink(space),true,'Space channels') : '';
  const composer = joined
    ? '<form class="chat-compose" data-chat-form><input name="text" aria-label="Message" maxlength="1000" required placeholder="Write a message…" autocomplete="off">'
      + '<button type="submit" class="button primary">' + icon('send') + ' Send</button><p class="form-error" role="alert"></p></form>'
    : '<div class="chat-gate"><p>Join this space to take part in the conversation.</p>'
      + action('Join space','join',{id:room,className:'button primary',glyph:'plus'}) + '</div>';
  const body = chatting
    ? '<div class="chat-history"><p class="chat-status" role="status">Loading messages…</p><div class="chat-log" role="log" aria-label="Chat messages"></div></div>' + composer
    : '<div class="community-posts"><div class="community-post-tools">' + action('Write a community post','compose',{className:'button primary',glyph:'feather'}) + sortControl() + '</div>'
      + postList(state.posts.filter(post => post.communityId === room),'Share the first piece with this community.') + '</div>';
  const heading = space ? '<a class="panel-link" href="' + spaceLink(space) + '">Back to writing space</a>' : '<a class="panel-link" href="#community">All communities</a>';
  return '<div class="room-back">' + heading + '</div>'
    + '<div class="chat-window' + (space ? ' public-space-chat' : '') + '"' + (chatting ? ' data-room="' + room + '" data-joined="' + joined + '" data-cursor="0"' : '') + '>'
    + (space ? '' : '<nav class="chat-sidebar" aria-label="Community rooms">' + navLink('Public · Global chat','#community/global',icon('globe'),current)
      + (communities ? '<div class="chat-room-label">Private groups</div>' + communities : '') + '</nav>')
    + '<section class="chat-main" aria-labelledby="chat-title"><header class="chat-header"><div class="chat-heading">' + roomIcon + '<div><h2 id="chat-title">' + escape(title)
    + '</h2><p>' + escape(description) + '</p></div></div>' + membership + (space ? '' : '<select class="chat-room-picker" aria-label="Choose chat room"><option value="#community/global">Public · Global chat</option>'
      + (communityOptions ? '<optgroup label="Private groups">' + communityOptions + '</optgroup>' : '') + '</select>') + channels + '</header>' + body + '</section></div>';
}

function chatEntry(message, position, global) {
  if (message.removed) return '';
  const menu = global && state.user.admin
    ? '<details class="chat-options"><summary aria-label="Message options for ' + escape(message.writer.name) + '" title="Message options">•••</summary>'
      + action('Remove','remove-global',{id:position + ':' + message.id,className:'chat-remove'}) + '</details>'
    : '';
  const time = new Date(message.time);
  return '<article class="chat-entry">' + avatar(message.writer,'small') + '<div><div class="chat-byline"><a class="author-name" href="' + writerLink(message.writer)
    + '">' + escape(message.writer.name) + '</a><time datetime="' + time.toISOString() + '" title="' + escape(time.toLocaleString())
    + '">' + escape(relativeTime(message.time)) + '</time></div><p>' + escape(message.text) + '</p></div>' + menu + '</article>';
}

function applyChat(panel, result, scroll = false) {
  const history = panel.querySelector('.chat-history');
  const status = history.querySelector('.chat-status');
  const atBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 40;
  const cursor = Number(panel.dataset.cursor);
  if (panel.dataset.room === 'global') {
    panel.dataset.admin = String(Boolean(state.user.admin));
    const version = result.moderationVersion || '';
    if (cursor && panel.dataset.version !== version) {
      history.querySelector('.chat-log').replaceChildren();
      panel.dataset.cursor = '0';
      panel.dataset.version = version;
      setTimeout(pollChat,0);
      return;
    }
    panel.dataset.version = version;
  }
  const unread = result.messages.slice(Math.max(0,cursor-result.cursor));
  if (unread.length) {
    history.querySelector('.chat-log').insertAdjacentHTML('beforeend',unread.map((m,i) => chatEntry(m,cursor+i,panel.dataset.room === 'global')).join(''));
    if (cursor && unread.some(m => !m.removed) && (atBottom || scroll)) arrive(history.querySelector('.chat-log').lastElementChild);
    panel.dataset.cursor = String(result.cursor+result.messages.length);
  }
  const message = history.querySelector('.chat-entry') ? '' : 'No messages yet. Say hello!';
  if (status.textContent !== message) status.textContent = message;
  if (scroll || atBottom) history.scrollTop = history.scrollHeight;
}

async function pollChat() {
  const panel = main.querySelector('.chat-window[data-room]');
  if (!panel || panel.dataset.loading || document.hidden) return;
  panel.dataset.loading = 'true';
  try {
    const query = new URLSearchParams({room:panel.dataset.room,after:panel.dataset.cursor});
    const response = await fidleConnection.request('/api/chat?' + query);
    if (!response.ok) throw new Error();
    applyChat(panel,await response.json());
  } catch {
    panel.querySelector('.chat-status').textContent = 'Couldn’t load messages. Reconnecting…';
  } finally {
    delete panel.dataset.loading;
  }
}

async function sendChat(form) {
  const panel = form.closest('.chat-window');
  const submit = form.querySelector('button');
  if (submit.disabled) return;
  const input = form.elements.text;
  const error = form.querySelector('.form-error');
  const text = input.value;
  submit.disabled = true;
  error.textContent = '';
  try {
    const response = await fidleConnection.request('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      room:panel.dataset.room, cursor:Number(panel.dataset.cursor), text
    })});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    applyChat(panel,result,true);
    if (input.value === text) input.value = '';
    if (document.activeElement === submit || document.activeElement === document.body) input.focus({preventScroll:true});
  } catch (errorResponse) {
    error.textContent = errorResponse.message || 'Couldn’t send your message. Try again.';
  } finally {
    submit.disabled = false;
  }
}

function profileMemberships(writer, own) {
  const spaces = writer.joinedSpaceIds.map(getSpace).filter(Boolean);
  const spaceLinks = spaces.map(space => '<li><a href="' + spaceLink(space) + '">' + spaceIcon(space)
    + '<span>' + escape(space.name) + '</span></a></li>').join('');
  const groupLinks = own ? state.communities.map(community => '<li><a href="' + communityLink(community)
    + '">' + icon('users') + '<span>' + escape(community.name) + '</span></a></li>').join('') : '';
  const writingSpaces = spaceLinks || own ? '<section aria-labelledby="profile-spaces"><h2 id="profile-spaces">Writing spaces</h2>'
    + (spaceLinks ? '<ul>' + spaceLinks + '</ul>' : '<a class="panel-link" href="#explore">Explore writing spaces</a>') + '</section>' : '';
  const communities = groupLinks ? '<section aria-labelledby="profile-communities"><h2 id="profile-communities">Your private communities</h2>'
    + '<ul>' + groupLinks + '</ul></section>' : '';
  return writingSpaces || communities ? '<div class="profile-memberships">' + writingSpaces + communities + '</div>' : '';
}

function writerPage(writer) {
  const own = writer.id === state.user.id;
  const posts = state.posts.filter(post => post.userId === writer.id && (own || !post.communityId));
  const filters = ['All',...Object.keys(types).filter(type => posts.some(post => post.type === type))];
  const selected = filters.includes(profileFilter) ? profileFilter : 'All';
  const shown = selected === 'All' ? posts : posts.filter(post => post.type === selected);
  const controls = own ? action('Edit profile','profile',{className:'button outline',glyph:'edit'})
    : follow(writer) + (writer.canMessage ? '<a class="button outline" href="#messages/' + escape(writer.id) + '">' + icon('inbox') + ' Message</a>' : '');
  const stats = '<div class="profile-stat"><strong>' + number.format(posts.length) + '</strong> Posts</div>'
    + [['Followers',writer.followers],['Following',writer.followingCount]].map(([label,count]) =>
      action(number.format(count) + ' ' + label,label.toLowerCase(),{id:writer.id,className:'profile-stat'})).join('');
  const featured = writer.poem ? '<section class="featured-poem" aria-labelledby="poem-heading"><h2 id="poem-heading">' + icon('feather')
    + ' Featured poem</h2>' + (writer.poemTitle ? '<h3>' + escape(writer.poemTitle) + '</h3>' : '')
    + '<p>' + escape(writer.poem) + '</p></section>' : '';
  const gallery = shown.map(post => {
    const lock = post.communityId ? '<span>Private group</span>' : '';
    return '<a class="profile-piece ' + types[post.type] + '" href="#post/' + post.id + '"><div class="piece-meta"><span>'
      + escape(post.type) + '</span>' + lock + '</div>'
      + (post.title ? '<h3>' + escape(post.title) + '</h3>' : '') + '<p>' + escape(post.text) + '</p>'
      + '<span>' + postDate(post) + '</span></a>';
  }).join('');
  return '<section class="panel profile-card"><div class="profile-banner"></div><div class="profile-details"><div class="profile-identity">'
    + avatar(writer,'profile-avatar') + '<div class="profile-name"><h1>' + escape(writer.name) + '</h1><p>@' + escape(writer.handle)
    + '</p></div><div class="profile-controls">' + controls + '</div></div><div class="profile-stats" aria-label="Profile statistics">' + stats + '</div>'
    + (writer.bio ? '<p class="profile-bio">' + escape(writer.bio) + '</p>' : '') + profileMemberships(writer,own)
    + (own ? '<div class="profile-account">' + action('Suggestions · ' + received().length,'received',{className:'button subtle',glyph:'idea'}) + (state.user.signedIn
      ? (state.user.admin ? action('Admin dashboard' + (state.user.reportCount ? ' · ' + state.user.reportCount + ' reports' : ''),'admin',{className:'button'}) : '') + action('Sign out','signout',{className:'button outline'})
      : '<a href="#signup" class="button subtle">Create an account</a>') + '</div>' : '') + '</div></section>'
    + featured + '<section aria-labelledby="profile-writing"><div class="profile-gallery-heading"><h2 id="profile-writing">Writing</h2>'
    + (own ? action('Write a post','compose',{className:'button subtle',glyph:'plus'}) : '') + '</div>'
    + (filters.length > 1 ? '<div class="tabs profile-filters" role="group" aria-label="Filter writing">'
      + filters.map(type => action(type,'profile-filter',{id:type,pressed:selected === type,className:'tab'})).join('') + '</div>' : '')
    + (gallery ? '<div class="profile-gallery">' + gallery + '</div>' : empty('No posts yet',own ? 'Your published writing will appear here.' : 'Check back for new writing.')) + '</section>';
}

const usernameField = '<label>Username<input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+" autocomplete="username" autocapitalize="none" spellcheck="false"></label>';
const usernameHelp = '<p id="username-help" class="auth-help">Use 3–24 letters, numbers or underscores. Usernames are saved in lowercase.</p>';

function usernamePage() {
  return '<section class="panel auth-card"><h1 class="section-title">Choose your username</h1>'
    + '<p class="auth-intro">Your unique username appears on your profile and alongside your writing.</p>'
    + form('auth/username',usernameField + usernameHelp,'Save username')
    + action('Sign out','signout',{className:'button subtle'}) + '</section>';
}

function authPage(signup) {
  if (state.user.signedIn) return '<section class="panel auth-card"><h1 class="section-title">You’re signed in</h1><a class="button primary" href="#profile">Go to your profile</a></section>';
  const heading = signup ? 'Create your Fidle account' : 'Sign in to Fidle';
  const fields = (signup ? '<label>Display name<input name="name" required maxlength="40" autocomplete="name"></label>' : '')
    + usernameField + (signup ? usernameHelp : '')
    + '<label>Password<input name="password" type="password" required maxlength="128" '
    + (signup ? 'autocomplete="new-password" minlength="12"' : 'autocomplete="current-password"') + '></label>' + (signup ? '<p class="auth-help">Use at least 12 characters.</p>' : '');
  const enabled = state.authProviders ?? {};
  const social = [['google','Google','G'],['facebook','Facebook','f']].map(([key,label,mark]) => {
    const content = '<span class="provider-mark ' + key + '" aria-hidden="true">' + mark + '</span>Continue with ' + label;
    return enabled[key] ? ((fidleConnection.pages || fidleConnection.android) ? action('Continue with ' + label,'provider',{id:key,className:'button outline'})
      : '<a class="button outline" href="/auth/' + key + '/start">' + content + '</a>')
      : '<button class="button outline" type="button" disabled>' + content + '</button>';
  }).join('');
  const providerErrors = {unavailable:'That sign-in option is awaiting setup.',expired:'The sign-in request expired. Start again.',cancelled:'Sign-in was cancelled.',failed:'Fidle couldn’t finish signing you in. Please try again.',configuration:'This sign-in provider needs to be reconnected by the site owner.',provider:'Fidle couldn’t reach or verify your sign-in provider. Please try again.',handoff:'The sign-in session couldn’t return to Fidle. Start again in this tab.'};
  const errorKey = new URLSearchParams(location.search).get('auth');
  const message = Object.prototype.hasOwnProperty.call(providerErrors,errorKey) ? '<p class="form-error" role="alert">' + providerErrors[errorKey] + '</p>' : '';
  return '<section class="panel auth-card"><h1 class="section-title">' + heading + '</h1>'
    + (signup ? '<p class="auth-intro">Keep your writing spaces, profile, and posts with you when you sign in elsewhere.</p>' : '')
    + message + form(signup ? 'auth/signup' : 'auth/signin',fields,signup ? 'Create account' : 'Sign in')
    + '<div class="auth-divider"><span>Or continue with</span></div><div class="auth-providers">' + social + '</div>'
    + (!enabled.google || !enabled.facebook ? '<p class="auth-help">Unavailable sign-in options are awaiting setup.</p>' : '')
    + '<p class="auth-switch">' + (signup ? 'Already have an account? <a href="#signin">Sign in</a>' : 'New to Fidle? <a href="#signup">Create an account</a>') + '</p></section>';
}

function searchPage() {
  const query = search.value.trim().toLowerCase();
  if (!query) return '<h1 class="section-title">Search</h1>' + empty('Find something to read','Search by a title, a writer, or a space.');
  const match = (...values) => values.some(value => value.toLowerCase().includes(query));
  const spaces = state.spaces.filter(space => match(space.name,space.description));
  const writers = Object.values(state.writers).filter(writer => match(writer.name,writer.handle));
  const posts = state.posts.filter(post => !post.communityId && match(post.title,post.text,post.type,state.writers[post.userId].name,...post.spaceIds.map(getSpace).filter(Boolean).map(space => space.name)));
  return '<h1 class="section-title">Search results</h1>'
    + (spaces.length ? '<section class="panel search-section"><h2>Spaces</h2>' + spaces.map(joinedSpaceRow).join('') + '</section>' : '')
    + (writers.length ? '<section class="panel search-section"><h2>Writers</h2>' + writers.map(writerRow).join('') + '</section>' : '')
    + (posts.length ? postList(posts) : spaces.length || writers.length ? '' : empty('No matches','Try another word or name.'));
}

// Animate actual navigation, never background refreshes or search keystrokes.
function arrive(element,frames = [{opacity:.58,transform:'translateY(7px)'},{opacity:1,transform:'none'}]) {
  if (!element?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate(frames,{duration:230,easing:'cubic-bezier(.2,.8,.25,1)'});
}

function render() {
  if (!state) return;
  const route = locationRoute();
  const [page,id,channel] = route.split('/');
  if (main.dataset.route !== route) {
    main.dataset.route = route;
    arrive(main);
  }
  const needsUsername = state.user.needsUsername;
  const account = state.user.signedIn && !needsUsername ? state.user.id : null;
  if (account !== bellUser) {
    bellUser = account;
    browserNotifications.syncAccount(account);
    bell.hidden = !account;
    updateBell([]);
    if (account) pollBell();
  }
  if (needsUsername && !main.querySelector('[data-form="auth/username"]')) {
    if (dialog.open) dialog.close();
    document.querySelector('.layout').classList.remove('community-layout');
    discover.hidden = true;
    signInLink.hidden = true;
    profileButton.innerHTML = avatar(state.user);
    main.innerHTML = usernamePage();
  }
  if (needsUsername) return;
  const space = page === 'space' ? getSpace(id) : undefined;
  const community = page === 'community' && id ? getCommunity(id) : undefined;
  const chatting = (page === 'community' && id === 'global') || Boolean((space || community) && channel === 'chat');
  const communityLayout = chatting || Boolean(community);
  if (page !== 'search') search.value = '';
  renderNav(route);
  document.querySelector('.layout').classList.toggle('community-layout',communityLayout);
  discover.hidden = communityLayout || ['spaces','explore','community','profile','writer','signin','signup','messages'].includes(page);
  if (!discover.hidden) renderDiscover();
  profileButton.innerHTML = avatar(state.user);
  signInLink.hidden = Boolean(state.user.signedIn) || page === 'signin' || page === 'signup';
  if (page === 'profile' || (page === 'writer' && id === state.user.id)) profileButton.setAttribute('aria-current','page');
  else profileButton.removeAttribute('aria-current');
  if (communityLayout) {
    const panel = main.querySelector('.chat-window[data-room]');
    if (!chatting || (panel?.dataset.room === 'global' && panel.dataset.admin !== String(Boolean(state.user.admin))) || panel?.dataset.room !== (community?.id ?? space?.id ?? 'global') || panel.dataset.joined !== String(!space || state.user.joined.includes(space.id))) {
      main.innerHTML = communityPage({space,community,chatting});
      pollChat();
    }
    return;
  }
  if (page === 'messages') directMessages.render(id);
  else if (page === 'home') main.innerHTML = home();
  else if (page === 'explore') { main.innerHTML = mySpacesPage(); requestAnimationFrame(() => main.querySelector('#explore-spaces')?.scrollIntoView()); }
  else if (page === 'spaces') main.innerHTML = mySpacesPage();
  else if (page === 'community' && !id) main.innerHTML = communityIndex();
  else if (page === 'saved') main.innerHTML = '<h1 class="section-title">Saved writing</h1>' + postList(state.posts.filter(post => state.user.saved.includes(post.id)),'Bookmark a post you’d like to read again.','Nothing saved yet');
  else if (page === 'search') main.innerHTML = searchPage();
  else if (page === 'invite' && /^[0-9a-f-]{36}$/.test(id)) {
    main.innerHTML = '<section class="panel invite-page"><h1 class="section-title">Join a private community</h1><p class="section-note">Accept this invitation to see the community’s posts and chat.</p>'
      + form('accept-invite','<input type="hidden" name="token" value="' + id + '">','Accept invitation') + '</section>';
  }
  else if (space) main.innerHTML = spacePage(space);
  else if (page === 'profile') main.innerHTML = writerPage(state.user);
  else if (page === 'signup' || page === 'signin') main.innerHTML = authPage(page === 'signup');
  else if (page === 'writer' && Object.prototype.hasOwnProperty.call(state.writers,id)) main.innerHTML = writerPage(state.writers[id]);
  else if (page === 'post' && state.posts.some(post => post.id === id)) main.innerHTML = renderPost(state.posts.find(post => post.id === id));
  else main.innerHTML = empty('Page not found','You can find more writing on the home feed.');
}

function openDialog(title, content, description = '') {
  dialog.innerHTML = '<div class="dialog-head"><div><h2 id="dialog-title">' + escape(title) + '</h2>' + (description ? '<p>' + escape(description) + '</p>' : '')
    + '</div><button type="button" class="icon-button" data-action="close" aria-label="Close dialog">' + icon('x') + '</button></div>' + content;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input,textarea')?.focus();
}

async function showConnections(id,kind) {
  const writer = Object.prototype.hasOwnProperty.call(state.writers,id) && state.writers[id];
  if (!writer) return;
  const heading = kind === 'followers' ? 'Followers' : 'Following';
  openDialog(heading,'<div class="connections-list"><p class="direct-status" role="status">Loading writers…</p></div>','@' + writer.handle);
  const list = dialog.querySelector('.connections-list');
  try {
    const response = await fidleConnection.request('/api/connections?' + new URLSearchParams({id}));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (!list.isConnected || !dialog.open) return;
    const people = data[kind].map(person => state.writers[person]).filter(Boolean);
    list.innerHTML = people.length ? people.map(writerRow).join('')
      : '<p class="direct-status">' + (kind === 'followers' ? 'No followers yet.' : 'No writers followed yet.') + '</p>';
  } catch (error) {
    list.textContent = error.message || 'Couldn’t load writers. Try again.';
  }
}

function form(name, fields, button) {
  return '<form method="post" class="dialog-form" data-form="' + name + '">' + fields + '<p class="form-error" role="alert"></p><div class="dialog-footer"><button type="submit" class="button primary">' + button + '</button></div></form>';
}

function editProfile() {
  const writer = state.user;
  const photoFields = '<div class="profile-photo-editor"><div class="profile-photo-preview">' + avatar(writer,'edit-avatar')
    + '</div><div><label>Profile picture<input type="file" accept="image/jpeg,image/png,image/webp"></label>'
    + '<button type="button" class="panel-link remove-photo"' + (writer.photoUrl ? '' : ' hidden')
    + '>Remove picture</button><span class="profile-photo-help">JPEG, PNG or WebP · Up to 10 MB</span></div></div>'
    + '<input type="hidden" name="photo" disabled><p class="form-error photo-error" role="alert"></p>';
  openDialog('Edit profile',form('profile','<label>Display name<input name="name" required maxlength="40" value="'
    + escape(writer.name) + '"></label>' + photoFields + '<label>Bio<textarea name="bio" maxlength="240" rows="3" placeholder="Tell readers a little about yourself">'
    + escape(writer.bio) + '</textarea></label><label>Featured poem title (optional)<input name="poemTitle" maxlength="72" value="'
    + escape(writer.poemTitle) + '"></label><label>Featured short poem<textarea name="poem" maxlength="600" rows="5" placeholder="Share a short poem on your profile">'
    + escape(writer.poem) + '</textarea></label>','Save profile'));

  const editor = dialog.querySelector('form');
  const fileInput = editor.querySelector('input[type=file]');
  const photo = editor.elements.photo;
  const preview = editor.querySelector('.profile-photo-preview');
  const remove = editor.querySelector('.remove-photo');
  const error = editor.querySelector('.photo-error');
  const submit = editor.querySelector('[type=submit]');
  function updatePhoto(url) {
    photo.disabled = false;
    photo.value = url;
    preview.innerHTML = avatar({...writer,photoUrl:url},'edit-avatar');
    remove.hidden = !url;
  }
  remove.addEventListener('click',() => {
    fileInput.value = '';
    error.textContent = '';
    updatePhoto('');
    fileInput.focus();
  });
  fileInput.addEventListener('change',async () => {
    const file = fileInput.files[0];
    if (!file) return;
    error.textContent = '';
    fileInput.disabled = remove.disabled = submit.disabled = true;
    try {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024) {
        throw new Error('Choose a JPEG, PNG or WebP image up to 10 MB.');
      }
      const image = await createImageBitmap(file);
      try {
        const side = Math.min(image.width,image.height);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 384;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0,0,384,384);
        context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,384,384);
        updatePhoto(canvas.toDataURL('image/jpeg',0.85));
      } finally {
        image.close();
      }
    } catch (problem) {
      fileInput.value = '';
      error.textContent = problem instanceof DOMException ? 'This image could not be opened.' : problem.message;
    } finally {
      fileInput.disabled = remove.disabled = submit.disabled = false;
    }
  });
}

function draftKey(community, source) {
  return 'fidle-draft:' + state.user.id + ':' + (source ? 'copy:' + source.id : community ? 'group:' + community.id : 'public');
}

function compose(spaceId, prompt = false, community, draft) {
  if (!state.user.signedIn) {
    openDialog('Sign in to write','<div class="profile-account"><a class="button primary" href="#signin">Sign in</a><a class="button outline" href="#signup">Create account</a></div>','Sign in to publish a post on Fidle.');
    return;
  }
  const spaces = joinedSpaces();
  const spaceOptions = spaces.map(space => '<label><input type="checkbox" name="spaceIds" value="' + space.id + '"'
    + (!prompt && space.id === spaceId ? ' checked' : '') + '>' + spaceIcon(space) + '<span>' + escape(space.name) + '</span></label>').join('');
  const shareTo = community ? '<input type="hidden" name="communityId" value="' + community.id + '">' : '<fieldset class="space-options"><legend>Also share to writing spaces (optional)</legend>'
    + (spaces.length ? '<div class="space-options-list">' + spaceOptions + '</div>' : '<p>Join a writing space to share posts there.</p>') + '</fieldset>';
  const defaultType = {poetry:'Poetry',fiction:'Fiction',prompts:prompt ? 'Thought' : 'Prompt'}[spaceId] || 'Thought';
  const typeSelect = '<fieldset class="writing-kinds"><legend>Writing type</legend><div>' + Object.entries(types).map(([type,tone],i) =>
    '<label><input type="radio" name="type" value="' + type + '"' + (type === defaultType ? ' checked' : '') + '><span class="' + tone + '">' + icon(['feather','idea','book','sparkles'][i]) + type + '</span></label>').join('') + '</div></fieldset>';
  const audience = community ? 'Private · ' + community.name : 'Public feed';
  openDialog(draft ? 'Prepare a public copy' : community ? 'Write a private group post' : 'Write a post',
    form('post','<p class="audience-label"><strong>Visible to:</strong> ' + escape(audience) + '</p>'
    + typeSelect + '<label>Title (optional)<input name="title" maxlength="90" placeholder="Give it a title"></label>'
    + '<label>Your writing<textarea name="text" required maxlength="4000" placeholder="Start with whatever comes to mind…"></textarea></label>'
    + '<label class="feedback-option"><input type="checkbox" name="openToFeedback"> Open to constructive feedback</label>'
    + shareTo + '<div class="composer-tools"><button type="button" class="button subtle" data-save-draft>Save draft</button>'
    + '<button type="button" class="button subtle" data-preview aria-expanded="false">Preview</button></div>'
    + '<p class="section-note" role="status" data-draft-status></p>'
    + '<section class="writing-preview" data-writing-preview hidden aria-label="Post preview"></section>',
    community ? 'Post to private group' : 'Publish to public feed'),
    draft ? 'Your private post and its discussion stay in the group.' : community ? 'Only group members can read this post.' : prompt ? dailyPrompt : '');
  const editor = dialog.querySelector('form');
  const fields = editor.elements;
  const preview = editor.querySelector('[data-writing-preview]');
  const previewButton = editor.querySelector('[data-preview]');
  const status = editor.querySelector('[data-draft-status]');
  const key = draftKey(community, draft);
  editor.dataset.draftKey = key;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  if (saved || draft) {
    const item = saved || draft;
    fields.title.value = item.title || '';
    fields.text.value = item.text || '';
    if (Object.hasOwn(types,item.type)) fields.type.value = item.type;
    fields.openToFeedback.checked = item.openToFeedback === true;
    if (saved) {
      if (Array.isArray(saved.spaceIds)) {
        for (const box of editor.querySelectorAll('input[name="spaceIds"]')) box.checked = saved.spaceIds.includes(box.value);
      }
      status.textContent = 'Draft restored from this device.';
    }
  }
  function showPreview() {
    if (preview.hidden) return;
    preview.innerHTML = (fields.title.value ? '<h3 class="post-title">' + escape(fields.title.value) + '</h3>' : '')
      + '<p class="post-copy ' + fields.type.value.toLowerCase() + '">' + escape(fields.text.value || 'Start writing to preview your post.') + '</p>';
  }
  editor.addEventListener('input', showPreview);
  previewButton.addEventListener('click', () => {
    preview.hidden = !preview.hidden;
    previewButton.setAttribute('aria-expanded', String(!preview.hidden));
    previewButton.textContent = preview.hidden ? 'Preview' : 'Hide preview';
    showPreview();
  });
  editor.querySelector('[data-save-draft]').addEventListener('click', () => {
    try {
      localStorage.setItem(key, JSON.stringify({title:fields.title.value,text:fields.text.value,type:fields.type.value,openToFeedback:fields.openToFeedback.checked,spaceIds:new FormData(editor).getAll('spaceIds')}));
      status.textContent = 'Draft saved on this device. Nothing was posted.';
    } catch { status.textContent = 'Couldn’t save a draft on this device.'; }
  });
}

function postDiscussion(id, suggested = false) {
  const post = state.posts.find(item => item.id === id);
  const items = (suggested ? post.suggestions : post.replies).map(reply => {
    const writer = state.writers[reply.userId];
    return '<div class="reply">' + avatar(writer,'mini') + '<div><strong>' + escape(writer.name) + '</strong><p>' + escape(reply.text) + '</p></div></div>';
  });
  const placeholder = suggested ? 'Which line stayed with you? Where did you pause? Suggest one specific change.' : 'What stayed with you?';
  const label = suggested ? 'Your suggestion' : 'Your reply';
  const thread = suggested && !items.length ? '<p class="section-note">No suggestions yet. Offer the writer a specific, constructive edit.</p>' : '';
  openDialog(suggested ? 'Suggestions' : 'Replies','<div class="reply-list">' + items.join('') + '</div>' + thread
    + form(suggested ? 'suggestion' : 'reply','<input type="hidden" name="id" value="' + id + '"><label>' + label
    + '<textarea name="text" required maxlength="1000" placeholder="' + placeholder + '"></textarea></label>',
    suggested ? 'Send suggestion' : 'Send reply'),post.title);
}

function notice(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {toast.hidden = true;},2800);
}

async function refresh() {
  if (mutating) return;
  const start = revision;
  const response = await fidleConnection.request('/api/state');
  if (!response.ok) throw new Error('Fidle couldn’t load. Try refreshing the page.');
  const snapshot = await response.json();
  if (start !== revision || mutating) return;
  const initial = !state;
  state = snapshot;
  // Keep the active form and its cursor intact when a background fetch finishes.
  if (!initial && !state.user.needsUsername && main.contains(document.activeElement)
      && document.activeElement.matches('input,textarea,select') && main.dataset.route === locationRoute()) return;
  render();
}

async function mutate(name, data) {
  if (mutating) throw new Error('One moment, another change is saving.');
  mutating = true;
  revision++;
  try {
    const response = await fidleConnection.request('/api/' + name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const next = await response.json();
    if (!response.ok) throw new Error(next.error);
    state = next;
    render();
    return next;
  } finally {
    mutating = false;
  }
}

document.querySelectorAll('[data-icon]').forEach(element => {element.innerHTML = icon(element.dataset.icon);});
profileButton.innerHTML = '<span class="avatar" aria-hidden="true">GW</span>';

document.addEventListener('keydown',event => {
  const menu = main.querySelector('.chat-options[open]');
  if (menu && event.key === 'Escape') {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});

document.addEventListener('click',async event => {
  const menu = main.querySelector('.chat-options[open]');
  if (menu && !menu.contains(event.target)) menu.open = false;
  const button = event.target.closest('button[data-action]');
  if (!button || !state) return;
  const {action: name, id} = button.dataset;
  try {
    if (state.user.needsUsername && name !== 'signout') {
      main.querySelector('[name="username"]')?.focus();
      return;
    }
    if (name === 'provider') {
      button.disabled = true;
      await fidleConnection.signIn(id);
    }
    else if (name === 'report') {
      openDialog('Report post',form('report','<input type="hidden" name="id" value="' + escape(id) + '"><label>Reason<select name="reason"><option>Inappropriate content</option><option>Harassment or hate</option><option>Spam</option><option>Plagiarism</option><option>Other</option></select></label><label>Details (optional)<textarea name="note" maxlength="400"></textarea></label>','Send report'),'Only the Fidle admin can review your report.');
    }
    else if (name === 'notifications') {
      openDialog('Notifications','<div class="alerts" role="region" aria-label="Recent activity">Loading…</div>');
      await pollBell();
    }
    else if (name === 'browser-notifications') await browserNotifications.open();
    else if (name === 'read-all') {
      const ids = alerts.filter(a => !a.read).map(a => a.id);
      for (let i=0;i<ids.length;i+=300) await fetchBell(ids.slice(i,i+300));
      drawAlerts();
    }
    else if (name === 'open-alert') {
      const item = alerts.find(a => a.id === id);
      if (!item) return;
      if (!item.read) await fetchBell([id]);
      if (item.kind === 'report') return await openAdmin(id);
      await refresh();
      const post = state.posts.find(p => p.id === item.postId);
      if (!post) { dialog.close(); return notice('Post no longer available.'); }
      showActivity(post,item.kind,id);
    }
    else if (name === 'received') showReceived();
    else if (name === 'read-feedback') {
      const item = received().find(x => x.reply.id === id);
      if (!item) return notice('Suggestion no longer available.');
      showActivity(item.post,'suggestion',id);
    }
    else if (name === 'remove-global') {
      const options = button.closest('.chat-options');
      options.open = false;
      options.querySelector('summary').focus();
      if (!confirm('Remove this message from Global Chat for everyone?')) return;
      const [position,messageId] = id.split(':');
      const response = await fidleConnection.request('/api/admin',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({operation:'remove-global',id:messageId,position:Number(position)})
      });
      if (!response.ok) throw new Error((await response.json()).error);
      button.closest('.chat-entry').remove();
      await pollChat();
      notice('Message removed.');
    }
    else if (name === 'admin') await openAdmin();
    else if (name === 'compose') {
      const [page,routeId] = locationRoute().split('/');
      const privateId = page === 'community' ? routeId : page === 'post' ? state.posts.find(post => post.id === routeId)?.communityId : undefined;
      compose(id || (page === 'space' ? routeId : ''),false,getCommunity(privateId));
    }
    else if (name === 'public-copy') {
      const draft = state.posts.find(post => post.id === id && post.communityId && post.userId === state.user.id);
      if (draft) compose(undefined,false,undefined,draft);
    }
    else if (name === 'prompt') compose('prompts',true);
    else if (name === 'create-space') openDialog('Create a space',form('space','<label>Space name<input name="name" required maxlength="40"></label>'
      + '<label>Description<textarea name="description" required maxlength="180" placeholder="What will people write about here?"></textarea></label>','Create space'));
    else if (name === 'create-community') openDialog('Create a private community',form('community','<label>Community name<input name="name" required maxlength="40" placeholder="e.g. Sunday Draft Club"></label>'
      + '<label>Description<textarea name="description" required maxlength="180" placeholder="What brings this group together?"></textarea></label>','Create community'),
      'Only invited members can see the posts and chat.');
    else if (name === 'invite') {
      button.disabled = true;
      const {inviteToken} = await mutate('invite',{id});
      const link = new URL(location.href);
      link.hash = 'invite/' + inviteToken;
      openDialog('Invite someone','<div class="dialog-form"><label>Invitation link<input id="invite-link" readonly value="' + escape(link.href)
        + '"></label>' + action('Copy link','copy-invite',{className:'button primary'}) + '</div>','Share this link with one person. It can be used once within 7 days.');
      dialog.querySelector('#invite-link').select();
    }
    else if (name === 'copy-invite') {
      const input = dialog.querySelector('#invite-link');
      input.select();
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(input.value);
        notice('Invitation link copied.');
      }
    }
    else if (name === 'close') dialog.close();
    else if (name === 'profile') editProfile();
    else if (name === 'followers' || name === 'following') await showConnections(id,name);
    else if (name === 'older-messages') directMessages.older();
    else if (name === 'signout') {
      await browserNotifications.signOut();
      await mutate('auth/signout',{});
      location.hash = 'signin';
      notice('Signed out.');
    }
    else if (name === 'profile-filter') {
      profileFilter = id;
      render();
      main.querySelector('.profile-filters [aria-pressed=true]')?.focus();
    }
    else if (name === 'tab') {
      tab = id;
      render();
      arrive(main.querySelector('.post,.empty'));
      if (tab === 'For you' && forYouSort === 'Recommended') refresh().catch(() => {});
      main.querySelector('.tab[aria-pressed="true"]')?.focus();
    }
    else if (name === 'writer') location.hash = 'writer/' + id;
    else if (name === 'replies' || name === 'suggestions') postDiscussion(id,name === 'suggestions');
    else if (name === 'share') {
      const link = new URL(location.href);
      link.hash = 'post/' + id;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(link.href);
        notice('Post link copied.');
      } else openDialog('Share this post','<div class="dialog-form"><label>Post link<input readonly value="' + escape(link.href) + '"></label></div>');
    } else if (['like','save','join','follow'].includes(name)) {
      await mutate(name,{id});
      const updated = Array.from(document.querySelectorAll('button[data-action="' + name + '"]')).find(item => item.dataset.id === id);
      updated?.focus({preventScroll:true});
      if (updated?.getAttribute('aria-pressed') === 'true') {
        arrive(updated.querySelector('svg'),[{transform:'scale(.8)'},{transform:'scale(1.23)',offset:.52},{transform:'scale(1)'}]);
      }
      if (name === 'follow' && button.closest('.connections-list')) {
        const row = button.closest('.writer-item');
        row.outerHTML = writerRow(state.writers[id]);
        dialog.querySelector('[data-action="follow"][data-id="' + id + '"]')?.focus({preventScroll:true});
      }
      if (name === 'save') notice(state.user.saved.includes(id) ? 'Added to saved writing.' : 'Removed from saved writing.');
    }
  } catch (error) {
    notice(error.message || 'Something went wrong. Try again.');
  } finally {
    if (name === 'invite' || name === 'provider') button.disabled = false;
  }
});

document.addEventListener('submit',async event => {
  const target = event.target;
  if (target.matches('[data-direct-form]')) {
    event.preventDefault();
    await directMessages.send(target);
    return;
  }
  if (target.matches('[data-chat-form]')) {
    event.preventDefault();
    await sendChat(target);
    return;
  }
  if (!target.matches('[data-form]')) return;
  event.preventDefault();
  const name = target.dataset.form;
  const fields = new FormData(target);
  const data = Object.create(null);
  fields.forEach((value,key) => {data[key] = value;});
  if (name === 'post') data.spaceIds = fields.getAll('spaceIds');
  const submit = target.querySelector('[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const result = await mutate(name,data);
    if (name === 'report') notice('Report sent to the admin.');
    if (name === 'reply' || name === 'suggestion') {
      if (target.isConnected && dialog.open) postDiscussion(data.id,name === 'suggestion');
    }
    else dialog.close();
    if (name === 'post') {
      try { localStorage.removeItem(target.dataset.draftKey); } catch {}
      location.hash = data.communityId ? communityLink(getCommunity(data.communityId)) : 'post/' + state.posts[0].id;
      notice('Your writing is posted.');
    }
    if (name === 'community' || name === 'accept-invite') {
      const link = communityLink(getCommunity(result.communityId));
      if (name === 'accept-invite') location.replace(link);
      else location.hash = link;
      notice(name === 'community' ? 'Your community is ready.' : 'You’ve joined the community.');
    }
    if (name === 'space') {
      const space = state.spaces.find(item => item.name === data.name.trim());
      location.hash = spaceLink(space);
      notice('Your space is ready.');
    }
    if (name === 'profile') notice('Profile saved.');
    if (['auth/signup','auth/signin','auth/username'].includes(name)) {
      history.replaceState(null,'',location.pathname + '#profile');
      render();
      main.focus({preventScroll:true});
      window.scrollTo(0,0);
      notice(name === 'auth/username' ? 'Username saved.' : name === 'auth/signup' ? 'Account created.' : 'Signed in.');
    }
  } catch (error) {
    target.querySelector('.dialog-footer').previousElementSibling.textContent = error.message || 'Try again.';
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#search-form').addEventListener('submit',event => {
  event.preventDefault();
  if (locationRoute() !== 'search') location.hash = 'search';
  else render();
});
search.addEventListener('input',() => {
  if (locationRoute() !== 'search') location.hash = 'search';
  else if (state && !state.user.needsUsername) main.innerHTML = searchPage();
});
document.addEventListener('keydown',event => {
  if (event.key === '/' && !dialog.open && !event.target.matches('input,textarea,select,[contenteditable]')) {
    event.preventDefault();
    search.focus();
  }
});
main.addEventListener('change',event => {
  if (event.target.matches('.chat-room-picker')) {
    location.hash = event.target.value;
    return;
  }
  if (event.target.id !== 'sort') return;
  if (locationRoute() === 'home' && tab === 'For you') forYouSort = event.target.value;
  else sort = event.target.value;
  render();
  main.querySelector('#sort')?.focus();
});
document.querySelector('.skip').addEventListener('click',event => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange',() => {
  if (dialog.open) dialog.close();
  profileFilter = 'All';
  render();
  window.scrollTo(0,0);
  if (locationRoute() !== 'search') {
    main.focus({preventScroll:true});
    refresh().catch(() => {});
  }
});
window.addEventListener('focus',() => {
  if (state && !dialog.open && !['signin','signup'].includes(locationRoute())) refresh().catch(() => {});
  pollChat();
  directMessages.poll();
});
document.addEventListener('visibilitychange',() => {
  pollChat();
  directMessages.poll();
});
setInterval(() => { if (!document.hidden) pollBell(); },15000);
window.addEventListener('focus',pollBell);
document.addEventListener('visibilitychange',() => { if (!document.hidden) pollBell(); });
setInterval(pollChat,2000);
setInterval(directMessages.poll,3500);
async function connect() {
  try {
    await fidleConnection.resume();
    await refresh();
  } catch {
    main.innerHTML = '<section class="empty"><h2>Couldn’t reach Fidle</h2><p>Check your connection and try again.</p>'
      + '<button class="button primary" id="retry">Try again</button></section>';
    main.querySelector('#retry').onclick = event => {
      event.currentTarget.disabled = true;
      connect();
    };
  }
}
connect();

async function openAdmin(reportId) {
  async function query(change) {
    const response = await fidleConnection.request('/api/admin',change && {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  let data = await query();
  openDialog('Admin dashboard','<div class="dialog-form moderation"><select aria-label="View"><option>Reports</option><option>Posts</option><option>Writers</option><option>Banned</option></select><input type="search" aria-label="Search" placeholder="Search by title, text or writer"><p role="status"></p><div class="mod-list"></div></div>','Deleting a post is permanent. Banning a writer leaves their posts in place.');
  const panel = dialog.querySelector('.moderation');
  const search = panel.querySelector('input');
  const view = panel.querySelector('select');
  const list = panel.querySelector('.mod-list');
  const status = panel.querySelector('[role=status]');
  if (!data.posts.some(p => p.reports.length)) view.value = 'Posts';
  let busy = false;
  function draw() {
    const authors = new Map(data.writers.map(w => [w.id,w]));
    const queue = view.value === 'Reports';
    const posts = queue || view.value === 'Posts';
    const rows = queue ? data.posts.flatMap(p => p.reports.map(report => ({...p,report}))).sort((a,b)=>b.report.time-a.report.time) : posts ? data.posts : data.writers.filter(w => view.value !== 'Banned' || w.banned);
    const term = search.value.trim().toLowerCase();
    list.replaceChildren();
    for (const row of rows) {
      const writer = posts ? authors.get(row.userId) : row;
      const label = writer ? writer.name + ' · @' + writer.handle + (writer.banned ? ' · Banned' : writer.registered ? '' : ' · Guest') : 'Sample writing';
      if (![label,row.title,row.text,row.report?.reason,row.report?.note].join(' ').toLowerCase().includes(term)) continue;
      const card = document.createElement('article');
      card.innerHTML = '<div class="post-meta">' + escape(label) + (row.group ? ' · Private group' : '') + '</div>'
        + (posts ? '<strong>' + escape(row.title || 'Untitled') + '</strong><p>' + escape(row.text) + '</p>' : '');
      if (queue) {
        if (row.report.id === reportId) card.classList.add('selected-report');
        const report = document.createElement('div');
        report.className = 'chosen-feedback';
        report.textContent = row.report.reason + ' · ' + new Date(row.report.time).toLocaleString() + (row.report.note ? ' — ' + row.report.note : '');
        card.prepend(report);
        control('Resolve','resolve',row.report.id,'Close this report and keep the post?');
      }
      function control(title,operation,id,prompt) {
        const button = document.createElement('button');
        button.className = 'button outline';
        button.textContent = title;
        button.onclick = async () => {
          if (busy || !confirm(prompt)) return;
          busy = true;
          status.textContent = 'Saving…';
          try {
            data = await query({operation,id});
            draw();
            status.textContent = {resolve:'Report closed.',delete:'Post deleted.',ban:'Writer banned.',unban:'Ban lifted.'}[operation];
            pollBell();
            refresh().catch(() => {});
          } catch (error) { status.textContent = error.message; }
          finally { busy = false; }
        };
        card.append(button);
      }
      if (posts) control('Delete post','delete',row.id,'Permanently delete “' + (row.title || row.text.slice(0,60)) + '” and its replies?');
      if (writer && writer.id !== state.user.id) {
        const verb = writer.banned ? 'Unban' : 'Ban';
        control(verb + ' writer',verb.toLowerCase(),writer.id,verb + ' @' + writer.handle + '?');
      }
      list.append(card);
    }
    status.textContent = list.childElementCount + ' results';
    list.scrollTop = 0;
  }
  search.oninput = view.onchange = draw;
  draw();
  if (reportId) {
    const selected = list.querySelector('.selected-report');
    if (selected) selected.scrollIntoView({block:'center'});
    else status.textContent = 'This report has already been reviewed.';
  }
}

function received() {
  return state.posts.filter(p => p.userId === state.user.id)
    .flatMap(post => post.suggestions.map(reply => ({post,reply})))
    .sort((a,b) => b.reply.time - a.reply.time);
}

function showReceived() {
  const rows = received().map(({post,reply}) => {
    const author = state.writers[reply.userId];
    return '<button type="button" class="feedback-item" data-action="read-feedback" data-id="' + escape(reply.id) + '">'
      + '<small>' + escape(author.name) + ' · ' + escape(new Date(reply.time).toLocaleDateString()) + '</small>'
      + '<strong>' + escape(post.title || post.text.slice(0,60)) + '</strong><span>' + escape(reply.text) + '</span></button>';
  });
  openDialog('Suggestions received',rows.join('') || '<p class="section-note">Suggestions on your writing will appear here.</p>',
    rows.length ? 'Select a suggestion to open it on your post.' : '');
}

function showActivity(post,kind,id) {
  dialog.close();
  if (locationRoute() !== 'post/' + post.id) history.pushState(null,'','#post/' + post.id);
  render();
  window.scrollTo(0,0);
  if (kind === 'like') return;
  const suggested = kind === 'suggestion';
  postDiscussion(post.id,suggested);
  const index = (suggested ? post.suggestions : post.replies).findIndex(item => item.id === id);
  const match = dialog.querySelectorAll('.reply')[index];
  if (!match) return;
  match.classList.add('chosen-feedback');
  match.tabIndex = -1;
  match.focus({preventScroll:true});
  match.scrollIntoView({block:'center'});
}

function updateBell(items) {
  alerts = items;
  const count = items.filter(item => !item.read).length;
  browserNotifications.badge(count);
  const badge = bell.querySelector('.bell-count');
  badge.hidden = !count;
  badge.textContent = count > 99 ? '99+' : count;
  bell.setAttribute('aria-label',count ? 'Notifications, ' + count + ' unread' : 'Notifications');
}

async function fetchBell(ids) {
  const account = bellUser;
  const request = ++bellRequest;
  const response = await fidleConnection.request('/api/notifications',ids?.length ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})
  } : undefined);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  if (request === bellRequest && account === bellUser) updateBell(data.items);
}

async function pollBell() {
  if (!bellUser) return;
  try {
    await fetchBell();
    drawAlerts();
  } catch {
    const panel = dialog.querySelector('.alerts');
    if (panel && dialog.open) panel.textContent = 'Couldn’t refresh notifications. Reopen the bell to try again.';
  }
}

function drawAlerts() {
  const panel = dialog.querySelector('.alerts');
  if (!panel || !dialog.open) return;
  const verbs = {like:'liked your post',reply:'replied to your post',suggestion:'suggested an edit',report:'New post report'};
  const symbols = {like:'heart',reply:'comment',suggestion:'idea',report:'flag'};
  const unread = alerts.filter(a => !a.read).length;
  const settings = '<div class="alerts-head">' + action('Browser notifications','browser-notifications',{className:'button subtle'}) + '</div>';
  const html = settings + ((unread ? '<div class="alerts-head"><strong>' + unread + ' unread</strong>' +
    action('Mark all as read','read-all',{className:'button subtle'}) + '</div>' : '')
    + (alerts.map(a => '<button type="button" data-action="open-alert" data-id="' + escape(a.id) + '" class="alert-row' + (a.read ? '' : ' unread') + '">'
      + '<span class="alert-symbol">' + icon(symbols[a.kind]) + '</span><span><strong>'
      + (a.kind === 'report' ? '' : escape(a.author) + ' ') + verbs[a.kind] + '</strong>'
      + '<span class="alert-title">' + escape(a.title) + '</span>'
      + (a.preview ? '<span class="alert-preview">' + escape(a.preview) + '</span>' : '')
      + '<small>' + escape(relativeTime(a.time)) + '</small></span></button>').join('')
      || '<p class="section-note">No notifications yet. Likes, replies and suggestions will appear here. Message alerts appear in Messages.</p>'));
  if (panel.innerHTML !== html) panel.innerHTML = html;
}
