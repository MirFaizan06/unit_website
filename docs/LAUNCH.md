# Launch guide

Follow this once, in order. Commands run in the project folder. Tick a step only after checking it.

## 1. Database and accounts (Supabase)

- [ ] Do the steps in the README under "Connect a real Supabase project".
- [ ] Authentication, URL configuration: set the site URL to the real address, and add
      `https://YOUR-ADDRESS/**` to the redirect URLs. Remove the localhost entry on the live project.
- [ ] Authentication, sign-in: keep email confirmation on, the minimum password length at 8, and
      password requirements at "Lowercase, uppercase letters and digits". The form asks for the same.
- [ ] Authentication, multi-factor: app authenticator (TOTP) must be enabled. Admin pages do not
      open without it.
- [ ] Connect an email provider (SMTP). The built-in one sends only a few emails an hour, so
      sign-ups would stop working on the first busy day.
- [ ] Open the Security Advisor in the dashboard and read every warning.
- [ ] Become the first admin with `supabase/first-admin.sql`, then open Admin in the app and set up
      the authenticator app.

## 2. Files (Cloudflare R2)

- [ ] Do the steps in the README under "Connect file storage". The bucket stays private.
- [ ] In the Cloudflare dashboard, set a billing alert. R2 is free only up to a limit.

## 3. The app itself (Vercel)

- [ ] Put the project in a private GitHub repository and import it in Vercel. Keep the root folder;
      `vercel.json` sets the build command and the output folder.
- [ ] Under Environment Variables, add those in `.env.example`. `VITE_CONTACT_EMAIL` is an address that
      someone reads and `VITE_GRIEVANCE_OFFICER` the name of that person. None of them is secret.
- [ ] Deploy, then connect the domain, set `VITE_APP_URL` to it and deploy again.
- [ ] Add the real address to `APP_ALLOWED_ORIGINS` and `r2-cors.json` of the file service, and
      repeat its last steps.
- [ ] Vercel's free plan is for personal, non-commercial use. Check its terms before turning on ads.

Netlify works the same way with `netlify.toml`. For Cloudflare Workers, fill in the three values in
`apps/web/wrangler.jsonc` and run `npm run deploy` in `apps/web`.

## 4. Words and data (the owner)

- [ ] Read the privacy notice, terms and upload guidelines in both languages, preferably with
      someone who knows Indian law. They promise an answer to complaints within 24 hours and a
      decision within 7 days. The date they show is in `apps/web/src/config/legal.ts`.
- [ ] Ask that person about members under 18. India's data protection rules bring duties about
      children's data and parents' consent, with most of them expected to apply from May 2027.
- [ ] Have a fluent Urdu reader check the Urdu.
- [ ] Decide the name, logo and domain.
- [ ] Look through the colleges in Admin, Lists. Unclear links are in `docs/DATA_REPORT.md`.
- [ ] Do not load `supabase/demo.sql`. It holds invented material.

## 5. Try it on the real address

- [ ] Sign up with a new address, confirm the email, finish the profile.
- [ ] Reset a password.
- [ ] Register an institution with a second address. As admin: verify it in Admin, Institutions. As the
      institution: upload a PDF. As admin: open it, approve it. As a student: download it.
- [ ] Rename a picture to `.pdf` and upload it. It must be refused.
- [ ] Open a material signed out. The page shows, the download asks to sign in.
- [ ] Send a material link in WhatsApp. The preview shows its title.
- [ ] Open `/sitemap.xml`, then submit it in Google Search Console.
- [ ] On a real phone, use the app in Urdu for five minutes.
- [ ] Delete the test accounts from their Profile pages.
- [ ] Make a backup and restore it into a second, empty project (below).

## Backup

Needs Docker Desktop on the computer, because the Supabase tool runs its export inside it. The free
plan has no automatic backups, so do this every week, and before every change to the database.

```
npx supabase db dump --remote --data-only -f backup-DATE.sql
```

The file contains names, email addresses and scrambled passwords of everyone. Keep it in an
encrypted place outside the project folder, and keep only the last few. The structure of the
database is in `supabase/migrations`, so it needs no export.

The PDF files are separate. Copy the bucket now and then with a tool such as rclone.

## Restore

Into a new project, never over a live one:

1. `npx supabase link` to the new project, then `npx supabase db push --remote` without the seed.
2. `npx supabase db query --remote -f supabase/before-restore.sql`
3. `npx supabase db query --remote -f backup-DATE.sql`
4. Compare the number of people and published materials in Admin, Overview.
5. Point the app and the file service at the new project.

The export starts by pausing the database's automatic steps, which is needed: without it the restore
stops at the first account. Rehearsed on 26 December 2026 between two local databases, where all 40
tables came back identical. Not yet tried between two real Supabase projects.

## If a change goes wrong

- App: in Vercel, open Deployments and choose Instant Rollback on the version before.
- File service: `npx wrangler rollback` in its folder.
- Database: there is no undo. Write a new migration that corrects it, or restore the backup.
