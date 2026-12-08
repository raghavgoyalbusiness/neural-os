# NEURAL OS

A personal AI brain: a 3D brain you can rotate, zoom and click into, nine compartments that store what you know, an assistant that retrieves it, and a Private Zone that the assistant cannot read.

![NEURAL OS home view](docs/home.png)

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5340. That is the whole setup. With no configuration the app runs in **local mode**:

- An embedded Postgres with pgvector, stored in `./.neural` (PGlite).
- One local account, no sign-in.
- An on-device search engine and extractive answers. Nothing is sent to an AI provider.
- Fictional sample data so the brain is not empty. Remove it with **Clear** in the top bar.

`npm run build && npm start` serves the production build on the same port.

## What is in it

| Area | What works |
| --- | --- |
| 3D brain | Two hemispheres with procedural folds, cerebellum and stem, travelling signals, particles, breathing. Drag to rotate, scroll or pinch to zoom, hover a compartment to light it, click to open its workspace. The camera moves to the compartment and returns with **Back to brain** or `Esc`. |
| Compartments | Memories, Work, Goals, People, Ideas, Travel, Personal, Health, Learning. Each has its own colour, sub-categories, stats and layout (timeline, cards, goal rings, people). Add, edit, archive, restore and delete items. |
| Documents | Upload PDFs, text files and images into any compartment. PDF and text content is extracted and indexed. Images are stored with your description, and described by a vision model when an OpenAI key is set. |
| Search | `⌘K` / `Ctrl K` searches every general item (vector similarity plus full-text). |
| Neural Assistant | Text and voice input. Answers from your items and links its sources. When you ask it to remember something it proposes a title, type and destination; nothing is saved until you approve. Conversations are not stored. |
| Dashboard | Brain Waves (four visual modes; they change the interface, they do not measure anything), Focus Mode with a session timer, Memory Storage computed from real rows. |
| Private Zone | Passphrase-protected, encrypted in the browser, excluded from search and the assistant. See below. |
| Mobile | Sidebar and dashboard become drawers, workspaces open as a bottom sheet you can swipe down, touch rotates the brain. |

## Modes

Everything is chosen by environment variables. Copy `.env.example` to `.env.local`.

| | Local (default) | With `OPENAI_API_KEY` | With Supabase variables |
| --- | --- | --- | --- |
| Database | PGlite in `./.neural` | same | Supabase Postgres |
| Accounts | one local user | same | Supabase Auth, email and password |
| Files | disk, `./.neural/uploads` | same | private Supabase Storage bucket |
| Embeddings | on-device hashing embedder | `text-embedding-3-small` | either |
| Answers | extractive, from the best match | chat model with retrieved context | either |

The same migration files and the same SQL run in both database modes, so row-level security and the Private Zone boundary are enforced by Postgres either way.

### OpenAI

Set `OPENAI_API_KEY`. `OPENAI_MODEL`, `OPENAI_EMBEDDING_MODEL`, `OPENAI_VISION_MODEL` and `OPENAI_BASE_URL` are optional. Items indexed under one embedding model are not searched with another: after switching, edit or re-add items to re-index them (sample data: **Clear**, then `curl -X POST localhost:5340/api/sample-data`).

With a key set, the text of your general items and your questions is sent to OpenAI. Private Zone entries are not.

### Supabase

1. Create a Supabase project.
2. In `.env.local` set `DATABASE_URL` (the `postgres` user's connection string), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `VAULT_SESSION_SECRET` (`openssl rand -hex 32`).
3. Apply the schema and create the storage bucket:

   ```bash
   npm run db:migrate
   ```

   It applies `supabase/migrations/*.sql`, checks that the connection can act as the two roles the app uses, checks that the general role has no access to the private schema, and creates the private bucket.
4. `npm run dev`, then create an account at `/login`.

Secrets are read only from environment variables on the server. The service role key is used only for the documents bucket.

## The Private Zone

The brief asked for real controls and for no claim that is not implemented. This is what is enforced, and where.

**Encryption happens in the browser.** Your passphrase is stretched with PBKDF2-SHA-256 (600,000 rounds). From the result, HKDF derives two independent values: a key-encryption key that never leaves the browser, and an authentication token that is sent to the server. A random 256-bit data key encrypts every entry with AES-256-GCM. The server stores that data key only in wrapped form, and stores the authentication token only as an scrypt hash. The server never receives the passphrase, the data key, or any entry text. Titles, bodies and tags are all inside the ciphertext.

**Storage is separate.** Private entries live in their own Postgres schema, `private_zone`, in a table with no plaintext columns: `id, user_id, iv, ciphertext, created_at, updated_at`.

**The general code path has no permission to read it.** Every general route, the search index and the assistant run as the `authenticated` database role, which holds no privileges on `private_zone`. Only the `/api/private/*` routes switch to a second role, `neural_vault`, and that role in turn holds no privileges on general data. A bug in search or in the assistant gets `permission denied` from Postgres, not private rows.

**Nothing private can enter the index.** `public.embeddings` has a CHECK constraint limiting it to the six general item types, and one function writes to it. The assistant also refuses Private Zone questions before any retrieval or model call.

**Access needs the passphrase.** Unlocking issues a 15-minute, HMAC-signed, `httpOnly`, `sameSite=strict` cookie scoped to `/api/private`. Five wrong attempts lock the zone for five minutes. The zone locks when you leave the view, after five idle minutes, and on reload, because the key is held only in memory.

**Permanent deletion is real.** Erasing deletes every entry and the wrapped key. Without the key, any copy of the ciphertext that survives in a backup cannot be decrypted.

**You can check it.** *Run check* in the Private Zone executes these tests against the live database and shows what Postgres answered. `tests/privacy.test.ts` puts a canary string in a private entry and asserts that it is absent from a dump of every table, from search and from assistant replies.

Limits you should know:

- A forgotten passphrase cannot be recovered or reset. You can only erase and start again.
- The server can see how many private entries you have, their sizes and timestamps, and when you unlocked.
- While unlocked, decrypted entries are in the page's memory. Malicious browser extensions, or a compromised server sending altered JavaScript, could read them. This is inherent to encryption in a web page.
- "Separate storage" means a separate schema with separate privileges in the same database, not a separate server.
- Local mode has no sign-in, so anyone using this machine can read general items. The Private Zone still needs its passphrase.
- Anything you type into the assistant is general content. Do not paste private details there.

## Data model

`supabase/migrations/0001_schema.sql`: `users`, `brain_compartments`, `memories`, `notes`, `projects`, `people`, `goals`, `documents`, `embeddings` (pgvector, HNSW and full-text indexes), `user_preferences`, plus the `match_memories` hybrid search function. Every table has forced row-level security on `user_id = auth.uid()`.

`supabase/migrations/0002_private_zone.sql`: schema `private_zone` with `vault_keys`, `private_entries`, `access_log`, and the `neural_vault` role.

## Tests and checks

```bash
npm test          # 35 tests
npm run typecheck
npm run lint
npm run build
```

| File | Covers |
| --- | --- |
| `tests/privacy.test.ts` | Role denial, index constraint, RLS between users, canary absent everywhere, unlock and lockout, session binding, wipe |
| `tests/memory.test.ts` | The brief's four example questions, save detection, index lifecycle, storage counts |
| `tests/openai.test.ts` | The OpenAI code path against a local stand-in server: request shape, context, save proposals, nothing private sent |
| `tests/postgres-driver.test.ts` | The Supabase-mode Postgres driver over the wire protocol against an embedded Postgres |

### Verified, and not

Verified by running it: local mode end to end in Chrome (every view, add/edit/archive/delete, PDF and text upload, search, assistant, save approval, the Private Zone from setup to wipe, dashboard cards, desktop and phone layouts), around 60 fps on an Apple GPU, and the production build.

Not verified, because no account or key was available:

- A real Supabase project: sign-in, Storage, and hosted pgvector. The driver and both migrations are tested against an embedded Postgres only.
- The real OpenAI API, including image description. Tested against a stand-in that returns OpenAI's documented response shapes.
- Voice input with a real microphone, and real phone hardware (tested with touch emulation).

## Layout

```
src/app/api/            route handlers; api/private/* is the only vault entry point
src/lib/db/             drivers (PGlite, node-postgres) and role switching
src/lib/ai/             embeddings, query understanding, retrieval, assistant
src/lib/vault/          crypto.ts runs in the browser, server.ts on the server
src/components/brain/   geometry, shaders, scene and camera
src/components/ui/      sidebar, dashboard, workspaces, assistant, Private Zone
supabase/migrations/    the schema, shared by both modes
```
