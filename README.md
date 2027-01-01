# U.N.I.T

Past papers, notes and practice papers for colleges in Jammu and Kashmir.

## Run it

```
npm install
npm run dev:local
```

Open http://localhost:5173. This runs the app with a small stand-in for Supabase that uses the real
migrations and access rules. Accounts and uploads
are kept when it stops, and `npm run dev:reset` erases them. Sign up skips the confirmation
email, and password reset links are printed in the terminal. The material listed is invented (titles
start with "Demo:") and comes from `supabase/demo.sql`, which is never sent to a real project.

To try uploads and review, sign in as `student@example.test`, `institution@example.test` or `admin@example.test`. The password is
`TEST_PASSWORD` in `scripts/dev-backend.mjs`. These accounts exist only in the local copy.

Admin pages also ask for a code from an authenticator app. In the local copy it is always `000000`.

## Connect a real Supabase project

1. Create a project at https://supabase.com. In its settings, turn on asymmetric JWT signing keys.
2. Copy `.env.example` to `apps/web/.env.local` and fill in the project URL and the anon
   (publishable) key. Never put the service role or secret key there.
3. Run `npx supabase login`, `npx supabase link`, then `npx supabase db push --remote --include-seed`.
4. In Authentication settings, add `http://localhost:5173/**` to the redirect URLs, keep email
   confirmation on, and set the minimum password length to 8.
5. Run `npm run dev`.
6. Sign up in the app, then run `supabase/first-admin.sql` in the SQL editor to become the first
   admin. There is no way to become an admin from the app itself.

## Connect file storage (Cloudflare R2)

Uploads and downloads go through the small service in `services/files`. The rest of the app works
without it.

1. In Cloudflare, create a private R2 bucket named `academic-resources-app`. Do not turn on public access.
2. Create an R2 API token limited to that bucket, with object read and write.
3. In `services/files/wrangler.jsonc`, fill in `SUPABASE_URL`, `R2_ACCOUNT_ID` and the addresses of
   the app in `APP_ALLOWED_ORIGINS`, separated by commas.
4. In `services/files`, run `npx wrangler login`, then `npx wrangler secret put` for each of
   `SUPABASE_SECRET_KEY`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Never put these in a file.
5. Put the app's addresses in `r2-cors.json` and run
   `npx wrangler r2 bucket cors set academic-resources-app --file r2-cors.json`.
6. Run `npm run deploy`, and put the address it prints in `VITE_R2_WORKER_BASE_URL`.
7. Check on the real bucket that an upload works, and that sending to the same link twice is refused.
   The local copy imitates this, so it has not been proven against R2 itself.

The Supabase project must use asymmetric signing keys (JWT signing keys in its settings).

## Put it online (Vercel, or Netlify)

`vercel.json` and `netlify.toml` hold the whole setup. Import the repository with the root folder as it
is, add the variables from `.env.example`, and deploy. The values are public. The secret keys of the
file service never belong there. A wrong value stops the build and says why.

The live site is built by Vercel from this repository: every push to `main` puts that version live.

Link previews and the sitemap run in `api/page.ts` on Vercel and `netlify/functions/page.ts` on
Netlify. Both use `apps/web/server`. Cloudflare Workers (`apps/web/wrangler.jsonc`) still works too.

## Ads

Without `VITE_AD_UNIT_PATH` there are no ads. With it, a rewarded ad from Google Ad Manager is offered
before each download. If there is none to show, the download starts anyway. AdMob is for phone apps
and does not work on a website. To try it, use Google's sample unit
`/22639388115/rewarded_web_example`. To stop ads without a new build, run this in the SQL editor:

```
update public.platform_settings set value = 'false' where key = 'ad_gate_enabled';
```

## Limits

- Sign-in, sign-up and password emails: Supabase, under Authentication, Rate limits.
- Changes: 120 a minute for each member (`check_request`). Searching for people: 40 a minute.
- A day or an hour: 20 uploads, 60 downloads, 10 reports, 30 shares, 60 follows, 5 requests.
- File service: 60 requests a minute for each member.
- Visitors who only read are not counted by the app. The host and Supabase protect against floods.

## Go live and look after it

`docs/LAUNCH.md` has the launch steps, backup and restore. `docs/ADMIN.md` is for admins.

## Check it

```
npm run typecheck
npm run lint
npm run test
npm run build
```

## Layout

- `apps/web/src/app` routes and providers
- `apps/web/src/components` shared interface: `ui` holds shadcn-style primitives, `layout` the shells
- `apps/web/src/routes` one file per page
- `apps/web/src/i18n` English (`en.ts`) and Urdu (`ur.ts`). `en.ts` is the source; a key missing
  from `ur.ts` fails the type check
- `apps/web/src/features` sign-in, onboarding, catalogue, files, admin and the university and college lists
- `apps/web/server` link previews, the sitemap and the security headers
- `services/files` the Cloudflare Worker that checks permission and signs file links
- `supabase` database migrations, seed data and access tests
- `data` the college dataset. `npm run data:build` rebuilds the seed and `docs/DATA_REPORT.md`
- `DECISIONS.md` where the build differs from the planning documents

## Language rules

Use logical classes (`ms-`, `pe-`, `start-`, `text-start`), never `ml-` or `left-`. Lint enforces this.
Put `dir="auto"` on titles, file names and anything a person typed.
