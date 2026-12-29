# Training portal

Static page, no build step. It signs in to Supabase, reads the training data and updates itself when the database changes.

- `index.html`, `style.css`, `app.js`: the page
- `supabase.js`: `@supabase/supabase-js` 2.120.0 (MIT), copied in so nothing loads from a CDN

The Supabase URL and publishable key in `app.js` are meant to be public. Row-level security answers only the owner's account, and sign-ups are closed to everyone else. Never add a secret or `service_role` key here.

## Sync button

The page cannot read Hevy itself. `Sync now` calls the Supabase edge function `sync-now`, which starts the Claude task "Sync training data". The task copies new Hevy and Garmin data into Supabase, and the open page updates on its own. The task's token lives only in the Supabase secret `SYNC_TOKEN`.
