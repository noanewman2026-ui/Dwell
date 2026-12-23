# Dwell v5.3 — Roommate Shared Living PWA

Next.js 14 + React 18 + Supabase. This release fixes the house-creation path for legacy accounts, exposes actionable Supabase errors, and adds six-digit email OTP verification.

## Deploy

1. Upload the contents of this folder to your GitHub repository (keep the `src`, `public`, and `supabase` folders).
2. In Vercel → Project → Settings → Environment Variables, set `NEXT_PUBLIC_SUPABASE_URL` to the project root URL (`https://YOUR_PROJECT.supabase.co`, without `/rest/v1/`) and set `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the project's anon/publishable key. Enable Production, Preview, and Development as needed.
3. Redeploy the project after changing environment variables.
4. In the Supabase SQL Editor for that same project, run the complete `supabase/schema.sql` file. It is designed to be re-runnable; still take a database backup before applying changes to a database containing important data. It repairs missing profile rows for existing Auth users and replaces the house creation RPC.
5. In Supabase → Authentication → URL Configuration, set **Site URL** to your deployed Vercel URL (for example `https://your-app.vercel.app`). Add that URL to **Redirect URLs**. Do not leave production pointed at `http://localhost:3000`.
6. Configure the email template as described in `SUPABASE_SETUP_V5.3.md`.

## Six-digit email confirmation

The app expects the Supabase **Confirm signup** email template to include `{{ .Token }}` (not only `{{ .ConfirmationURL }}`). The app verifies that code with `supabase.auth.verifyOtp({ type: 'signup', ... })`. See `SUPABASE_SETUP_V5.3.md` for the exact template.

## Notes

- The Supabase URL is the project root URL, not the REST endpoint.
- Never put a Supabase `service_role` key in a `NEXT_PUBLIC_` variable or in browser code.
- Existing users can sign in; the house-creation RPC repairs a missing profile row before creating the house and admin membership atomically.
- Run `npm install` then `npm run build` locally, or use Vercel's build logs to verify deployment.


## User feedback (v5.3 update)

After deploying this version, run the updated complete `supabase/schema.sql` in the Supabase SQL Editor. This creates the `user_feedback` table and its row-level security policies. Testers can submit feedback from Settings → Send feedback. House administrators can review submissions in the same section. Feedback is stored in your Supabase project; it is not emailed automatically.
