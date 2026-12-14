const day = 24 * 60 * 60 * 1000;
const historyWindow = 30 * day;
const segmenter = new Intl.Segmenter(undefined,{granularity:'word'});

const personalizedMix = ['interest','fresh','interest','discovery','interest','fresh','interest','discovery','interest','fresh'];
const starterMix = ['Poetry','Thought','Fiction','Poetry','Thought','Prompt','Poetry','Fiction','Thought','Poetry'];

function estimatedReadingMs(post) {
  let words = 0;
  for (const segment of segmenter.segment([post.title,post.text].filter(Boolean).join(' '))) {
    if (segment.isWordLike) words++;
  }
  const wordsPerMinute = post.type === 'Poetry' ? 180 : 240;
  return Math.max(3000,Math.round(words * 60000 / wordsPerMinute));
}

function completion(post, activeMs) {
  return Math.min(1,activeMs / estimatedReadingMs(post));
}

function recordReading(user, post, activeMs, now = Date.now()) {
  if (activeMs < 1500) return false;
  const history = user.reading ??= {};
  const duration = Math.min(activeMs,estimatedReadingMs(post));
  const previous = history[post.id];
  if (previous && now - previous.time < historyWindow && previous.ms >= duration) return false;
  history[post.id] = {ms:duration,time:now};
  const recentPosts = Object.entries(history).filter(([,event]) => now - event.time < historyWindow)
    .sort((a,b) => b[1].time - a[1].time).slice(0,200);
  user.reading = Object.fromEntries(recentPosts);
  return true;
}

function postSpaces(post) {
  return post.spaceIds ?? (post.spaceId ? [post.spaceId] : []);
}

function affinities(user, posts, now) {
  const scores = new Map();
  for (const post of posts) {
    if (post.userId === user.id) continue;
    const event = user.reading?.[post.id];
    const age = event ? now - event.time : Infinity;
    const read = age < historyWindow ? completion(post,event.ms) * 2 ** (-age / (14 * day)) : 0;
    const saved = user.saved.includes(post.id);
    const suggested = post.suggestions?.some(item => item.userId === user.id);
    const replied = post.replies?.some(item => item.userId === user.id);
    const liked = post.likes.includes(user.id);
    const signal = read + (saved ? 0.6 : 0) + (suggested ? 0.6 : 0) + (replied ? 0.35 : 0) + (liked ? 0.15 : 0);
    if (!signal) continue;
    const keys = ['type:' + post.type,'writer:' + post.userId,...postSpaces(post).map(id => 'space:' + id)];
    for (const key of keys) {
      const score = scores.get(key) ?? {total:0,samples:0};
      score.total += signal;
      score.samples++;
      scores.set(key,score);
    }
  }
  return new Map([...scores].map(([key,{total,samples}]) => [key,total / (samples + 1)]));
}

function rankRecommendations(user, posts, readers, now = Date.now()) {
  const publicPosts = posts.filter(post => !post.communityId);
  const interest = affinities(user,publicPosts,now);
  const personalized = interest.size > 0 || user.following.length > 0 || user.joined.length > 0;
  const reach = new Map();
  for (const reader of readers) {
    for (const [id,event] of Object.entries(reader.reading ?? {})) {
      if (now - event.time < historyWindow) reach.set(id,(reach.get(id) ?? 0)+1);
    }
  }

  const candidates = publicPosts.map(post => {
    const spaces = postSpaces(post);
    const event = user.reading?.[post.id];
    const read = event && now - event.time < historyWindow ? completion(post,event.ms) : 0;
    const freshness = 2 ** (-Math.max(0,now - post.time) / (3 * day));
    const genre = interest.get('type:' + post.type) ?? 0;
    const topic = Math.max(0,...spaces.map(id => interest.get('space:' + id) ?? 0));
    const author = interest.get('writer:' + post.userId) ?? 0;
    const direct = (user.following.includes(post.userId) ? 0.4 : 0) + (spaces.some(id => user.joined.includes(id)) ? 0.28 : 0);
    const seenPenalty = 0.55 * read;
    return {
      post,
      interest:2 * genre + 0.75 * topic + 0.5 * author + direct + 0.22 * freshness - seenPenalty,
      fresh:freshness / (1 + 0.35 * (reach.get(post.id) ?? 0)) - seenPenalty,
      discovery:0.4 * freshness - 0.3 * Math.min(genre,1) - seenPenalty
    };
  });

  const sortedBy = key => [...candidates].sort((a,b) => b[key]-a[key] || b.post.time-a.post.time || a.post.id.localeCompare(b.post.id));
  const fresh = sortedBy('fresh');
  const lanes = personalized
    ? {interest:sortedBy('interest'),fresh,discovery:sortedBy('discovery')}
    : Object.fromEntries([...new Set(starterMix)].map(type => [type,fresh.filter(item => item.post.type === type)]));
  const mix = personalized ? personalizedMix : starterMix;
  const selected = [];
  const used = new Set();
  const authors = new Map();
  for (let index = 0; index < candidates.length; index++) {
    if (index % mix.length === 0) authors.clear();
    const remaining = item => !used.has(item.post.id);
    const distinct = item => remaining(item) && (authors.get(item.post.userId) ?? 0) < 2;
    const {post} = lanes[mix[index % mix.length]].find(distinct) ?? fresh.find(distinct) ?? fresh.find(remaining);
    used.add(post.id);
    authors.set(post.userId,(authors.get(post.userId) ?? 0)+1);
    selected.push(post.id);
  }
  return selected;
}

module.exports = {estimatedReadingMs,completion,recordReading,rankRecommendations};
