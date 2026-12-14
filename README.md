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

Guest profiles and group memberships are associated with the current browser until the visitor creates an account.

## Accounts and provider setup

Fidle supports username and password accounts. Creating an account from a guest session keeps that profile's writing and memberships. Visitors can also keep browsing as guests.

Google and Facebook sign-in are available when both values for a provider are configured in the host's runtime settings:

| Provider | Runtime settings | Callback path |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/auth/google/return` |
| Facebook | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `/auth/facebook/return` |

Register each callback with the provider using the full HTTPS origin that visitors will use. Store the client secrets in the hosting dashboard. Deploy again after updating runtime settings. To use a custom hostname, attach a domain you control in Sites and register its callback URLs with the providers.
