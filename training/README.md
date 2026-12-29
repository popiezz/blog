# Training portal

Static page, no build step. It signs in to Supabase, reads the training data and updates itself when the database changes.

- `index.html`, `style.css`, `app.js`: the page
- `supabase.js`: `@supabase/supabase-js` 2.120.0 (MIT), copied in so nothing loads from a CDN

The Supabase URL and publishable key in `app.js` are meant to be public. Row-level security answers only the owner's account, and sign-ups are closed to everyone else. Never add a secret or `service_role` key here.

## Garmin day details

Home and Body read `daily_metrics.garmin`, one JSON object per day with Garmin's own field names: `stats`, `sleep`, `readiness`, `hrv`, `status`, `intensity` and `bb` (the Body Battery curve as `[epoch ms, level]`). `ingest_garmin_day(day, json)` merges into it, and `dashboard()` returns the last 45 days. A part that is missing is left out of the page.

## Calendar

`dashboard()` also returns `calendar`, the synced Google events, and `bills`. `ingest_calendar(calendar, from, to, [[start, end, title], ...])` replaces one calendar's events between two dates.

A row in `bills` has a first date (`anchor`) and a rhythm (`every`). When it also has `alert`, a pattern for the title of its event in the alerts calendar, that event decides the dates, moved by `alert_offset` days, and the amount if it differs by a dollar or more. An alert with a price that matches no row is shown as a bill too. Names, amounts and calendar ids live only in the database. Keep them out of this repository.

## Food

The Food tab and the Home food card read FatSecret live through the Supabase edge function `fatsecret`. FatSecret's terms limit keeping diary data to 24 hours, so the page holds it in memory only and nothing is written to the database or `localStorage`. The link to FatSecret at the bottom of the tab is required.

The function needs the secrets `FATSECRET_KEY` and `FATSECRET_SECRET` (OAuth 1.0 consumer key and secret). The access token is in `fatsecret_auth`, which only the function can read. Targets per phase are in the setting `food_targets`, and the suggested goal weight is `goal_weight_kg`. FatSecret's API can set a goal weight, but not a calorie target.

## Sync button

The page cannot read Hevy, Garmin or Google Calendar itself. `Sync now` calls the Supabase edge function `sync-now`, which starts the Claude task "Sync training data". The task copies new Hevy, Garmin and calendar data into Supabase, and the open page updates on its own. The task's token lives only in the Supabase secret `SYNC_TOKEN`.
