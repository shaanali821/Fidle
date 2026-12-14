const spaces = [
  {id:'poetry', name:'Poetry Corner', icon:'feather', color:'pink', count:1284, description:'Verses, fragments, and everything in between.'},
  {id:'thoughts', name:'Midnight Thoughts', icon:'moon', color:'violet', count:956, description:'For the thoughts that show up after the world gets quiet.'},
  {id:'fiction', name:'Tiny Fiction', icon:'book', color:'peach', count:742, description:'Small stories with worlds of their own.'},
  {id:'prompts', name:'Writing Prompts', icon:'sparkles', color:'green', count:613, description:'A little inspiration for the next thing you write.'}
];

const writers = [
  {id:'maya', name:'Maya Chen', handle:'mayawrites', avatar:'maya'},
  {id:'elio', name:'Elio Rivers', handle:'eliorivers', avatar:'elio'},
  {id:'nia', name:'Nia Morgan', handle:'niainwords', avatar:'nia'},
  {id:'sana', name:'Sana Patel', handle:'sanainink', avatar:'sana'},
  {id:'noah', name:'Noah Kim', handle:'noahnotes', avatar:'noah'}
];

const now = Date.now();
const posts = [
  {id:'small-things', userId:'maya', spaceId:'poetry', type:'Poetry', title:'The quiet between things', text:'There is a kind of magic in the in-between.\nThe breath before you speak,\nthe light before the rain,\nthe moment a stranger almost becomes a friend.', time:now-7200000, baseLikes:128, replies:[{id:'sample-1', userId:'nia', text:'“The light before the rain” is such a lovely line.', time:now-3500000},{id:'sample-2', userId:'elio', text:'This made me slow down for a second. Thank you.', time:now-2600000}], likes:[]},
  {id:'first-coffee', userId:'elio', spaceId:'thoughts', type:'Thought', title:'On doing nothing', text:'I sat by the window this morning and drank my coffee before it got cold. Left my phone on the kitchen counter. Watched a pigeon consider the gutter.\n\nIt was ten minutes, maybe twelve. It felt like getting an afternoon back.', time:now-18000000, baseLikes:76, replies:[], likes:[]},
  {id:'lost-and-found', userId:'nia', spaceId:'fiction', type:'Fiction', title:'The lost and found', text:'On Tuesday, she went back for the umbrella she’d left at the station. The man behind the desk handed her a yellow one.\n\n“Mine was blue,” she said.\n\n“Then it hasn’t happened yet,” he told her, and put it back.', time:now-28000000, baseLikes:49, replies:[], likes:[]},
  {id:'pocket', userId:'sana', spaceId:'prompts', type:'Prompt', title:'Something in your pocket', text:'Your character reaches into an old coat and finds something they thought they’d lost forever. What is it? Give yourself five minutes and see where it goes.', time:now-41500000, baseLikes:38, replies:[], likes:[]}
];

const chats = {
  global: [
    {id:'welcome-maya', userId:'maya', text:'What are you working on today? I’m trying to turn a line I wrote on the bus into a poem.', time:now-5700000},
    {id:'welcome-elio', userId:'elio', text:'A story that takes place entirely in a laundromat. I can hear the dryers, but I still haven’t figured out the ending.', time:now-5400000},
    {id:'welcome-nia', userId:'nia', text:'I love a story with such a specific setting. I’m collecting overheard snippets for a bit of dialogue practice.', time:now-4600000}
  ],
  poetry: [
    {id:'welcome-poetry', userId:'maya', text:'Does anyone else read their poems out loud when editing? I keep finding places where I want to pause.', time:now-6300000}
  ]
};

module.exports = {spaces, writers, posts, chats};
