# A backend of our own

IndustryBridge Ultra gets its own Supabase project. The backend of `industrybridge-platform` and `industrybridge-prototype`
was handed in for a competition and must not change, so both scripts here refuse to touch it.

**State on 28 December 2026:** the project `oedcwgsglchkxabybxqu` is set up with its tables, demo data, functions and job worker,
and the website in this branch points at it. It has no AI key yet, so no agent can think there. These are the steps, for another
project or a fresh start:

1. Make a new, empty project at [supabase.com/dashboard](https://supabase.com/dashboard) (region Singapore). Its reference is
   the 20 letters in its address.
2. Make an access token for this project alone at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens):
   Database, Auth config, Edge Functions and Edge function secrets "Read and write", Project settings and API keys "Read only".
   With Project settings on "Read and write" the script also sets the sign-in addresses. Without it, it prints them for you to fill in.
3. Put the token, and the keys you have, into the shell (never into this repository), and run:

   ```
   node backend/setup.mjs <reference> --dry-run     # shows what it would do
   node backend/setup.mjs <reference>
   ```

   It loads the tables and the demo data, sets the addresses, makes the worker secret, copies the keys, deploys the functions
   and starts the job worker. Running it again only applies SQL files that are new.
4. Point the website at it with the command that the script prints, then run the tests:

   ```
   node backend/point-site.mjs <reference> <publishable key>
   ```

| Key | Without it |
| --- | --- |
| `NEBIUS_API_KEY`, or one of `GROQ_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `ILMU_API_KEY`, `CF_API_TOKEN` + `CF_ACCOUNT_ID` | no agent can think: at least one is needed |
| `NEBIUS_PRIMARY=on` | Nebius is not asked first |
| `NEBIUS_ZDR=on` | photos and private briefs do not go to Nebius. Only after Zero Data Retention is on in the Token Factory console |
| `TAVILY_API_KEY` | the search for companies on the web uses the other providers |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `DEMO_INBOX` | no mail is sent |
| `TWILIO_AUTH_TOKEN`, `TWILIO_ACCOUNT_SID`, `TWILIO_NUMBER`, `DEMO_PHONES` | no real phone calls ([supabase/functions/README.md](../supabase/functions/README.md)) |

New keys of the free providers have limits of their own. The keys of the shared backend would share its limit.

By hand, later: Google sign-in needs its own client in the Supabase dashboard (sign-in by mail works without it), and
`app_settings.phone_line` gets the number when the phone line is ready. A free project pauses after a week without visitors.

Not touched: the Jira app, which keeps the backend it was handed in with, and the Sponsor
Scout on the first website with its pass in `agents/passes.json` and its copy in `peers/`. It only reads public data there. The other way is one container on Nebius: [nebius/README.md](../nebius/README.md).
