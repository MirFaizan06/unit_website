# Admin handbook

## Every day

Open Admin. The overview shows what is waiting.

1. **Reports** first, starting with personal information and permission. Hide the material while you
   check. Hiding can be undone.
2. **Review uploads.** Open the file and look at every page. Refuse it if you see:
   - roll numbers, marks, phone numbers, signatures or faces
   - a scanned textbook or paid course material
   - a paper from an exam that has not finished
   - anything that asks you to click a link, enable something or enter a password
3. **Institutions.** A university or college that wants to upload in its own name waits here. Find its
   phone number or email address on its own website, not in the registration, and ask there whether
   this person acts for it. Verify only after a clear yes. An address such as Gmail proves nothing.
   **Home page list** on the same page shows which names visitors see on the home page and
   in the search lists. A name appears by itself once it has published material; untick it to keep
   it off.

Files are checked for size and for being a real PDF. They are **not** scanned for viruses, so a
person looking at each file is the protection. Open files in the browser, not in a PDF program.

## Every week

- Make a backup (`docs/LAUNCH.md`).
- Look at the Supabase and Cloudflare usage pages.

## Every month

- Admin, Overview, **Clean up now**. The privacy notice promises that old data goes, and this does it.
- Read the log. Every admin change is there.
- `npm audit` in the project folder, for known problems in the libraries.

## Limits to watch

Recorded in December 2026. Providers change them, so check their pages.

| What                       | Free limit                     | Act at |
| -------------------------- | ------------------------------ | ------ |
| Database size              | 500 MB                         | 350 MB |
| Database traffic           | 5 GB a month, plus 5 GB cached | 4 GB   |
| Stored files               | 10 GB                          | 7 GB   |
| Cloudflare Worker requests | 100,000 a day                  | 70,000 |

A free Supabase project pauses after about a week without use. Open its dashboard and press Restore.
Nothing is lost, but the site does not work until then.

## When something happens

- **Someone wants material taken down.** Hide it at once, then find out. Remove it if they are right.
  Removed files are deleted by the clean-up after 180 days. For personal information do not wait:
  delete the file in the R2 bucket as well.
- **An admin lost their phone.** Another person with access to the Supabase dashboard removes the
  authenticator under Authentication, Users. The admin sets it up again at the next sign-in.
- **An admin leaves.** Set their `account_type` to `student` in the SQL editor. They can then delete
  the account themselves.
- **An admin account may be stolen.** In the dashboard, ban the user first. Then read the log.
- **A secret key leaked.** Replace it at the provider, then run `npx wrangler secret put` again in
  `services/files`.
- **Personal data leaked.** Write down what, when and who. Get legal advice the same day, because
  the law may require telling the people affected and the authorities.
- **Uploads fail for everyone.** Open `/v1/health` on the file service. If it answers, check the R2
  limits and that `SUPABASE_SECRET_KEY` is still valid.
