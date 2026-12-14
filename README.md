# Fidle

Fidle is a writing community for poems, short fiction, thoughts, and prompts. The app includes profiles, public writing spaces, invite-only groups, chat, and a personalized feed.

[Open the live Fidle website](https://fidle-writing.shaanali8213.chatgpt.site)

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm start
```

Open `http://localhost:3000`. Local records are stored in `data/fidle.sqlite`. Set `PORT` or `FIDLE_DATA_DIR` to change the server port or data directory.

## Hosted build

`npm run build` packages the frontend and Cloudflare Worker at `dist/server/index.js`. The deployment binds a D1 database as `DB` and applies the SQL in `drizzle/`. Production data stays in the host’s database. The source includes sample writing and excludes runtime databases.

Profiles and group memberships are associated with the guest session cookie in the current browser.
