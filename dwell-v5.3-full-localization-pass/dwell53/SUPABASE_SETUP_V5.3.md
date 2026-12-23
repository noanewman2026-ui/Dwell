# Supabase setup — Dwell v5.3

## A. Apply the database update

1. Open the Supabase project that matches the URL configured in Vercel.
2. Back up the database if it contains data you need to keep.
3. Open **SQL Editor → New query**.
4. Paste and run the entire `supabase/schema.sql` file from this v5.3 project.
5. Confirm the query completes successfully. The script repairs missing `profiles` rows for existing Auth users and installs the robust `create_house_with_member` RPC.

If house creation still fails, v5.3 now displays the Supabase message and error code in the app. Use that exact message to diagnose the remaining policy/schema issue. Do not share secret keys.

## B. Configure six-digit signup codes

In Supabase Dashboard → **Authentication → Email Templates → Confirm signup**:

- Subject: `Your Dwell verification code`
- Replace the template body with:

```html
<h2>Confirm your email for Dwell</h2>
<p>Enter this 6-digit code in the Dwell app to verify your email address:</p>
<p style="font-size: 28px; font-weight: bold; letter-spacing: 8px;">{{ .Token }}</p>
<p>This code expires according to your Supabase email OTP settings. If you did not create a Dwell account, you can ignore this email.</p>
```

The key template variable is `{{ .Token }}`. Do not use only `{{ .ConfirmationURL }}` if you want a code-entry flow.

Supabase Auth → **Providers → Email**: keep email signups enabled. Check the OTP expiry and email rate limits. The code-entry screen accepts the six-digit token (and allows up to eight digits in case the project's OTP length is configured differently).

## C. Set production URLs

In Authentication → URL Configuration:

- **Site URL**: your actual deployed Vercel URL, e.g. `https://your-dwell-app.vercel.app`.
- **Redirect URLs**: add the exact Vercel domain and any preview domains you intend to use.

The signup code flow does not rely on a localhost confirmation link. Existing confirmation emails already sent before the template change may still contain links; request a new signup code after deploying v5.3.

## D. Vercel environment variables

- `NEXT_PUBLIC_SUPABASE_URL`: `https://YOUR_PROJECT_REF.supabase.co` (no `/rest/v1/`).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the project's anon key, or the publishable key if using the newer key format.

Select the environments you deploy to, save, and redeploy. Never use the `service_role` key in a `NEXT_PUBLIC_` variable.

## E. Verify the installed RPC (optional)

Run this in Supabase SQL Editor. It should return one row for `create_house_with_member`:

```sql
select routine_schema, routine_name, routine_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name = 'create_house_with_member';
```

To inspect whether the signed-up user has a profile, run this while signed in to the app and inspect the app's visible user ID in the browser's Supabase Auth session only if you know how to do so. Do not paste access tokens or secret keys into SQL or chat. The app and RPC now both attempt safe profile repair automatically.

## F. End-to-end test after deployment

1. Create a new test account and confirm that the email contains a numeric code.
2. Enter the code in Dwell; the app should proceed to the Create House / Join House screen.
3. Create a house with a short name, such as `Test Apt`.
4. Confirm that the app opens the household dashboard and that the signed-in user is an admin.
5. Sign out and sign in again; confirm the same household loads.
6. Test with a pre-existing Auth account too. The new RPC repairs a missing profile row for this case.
