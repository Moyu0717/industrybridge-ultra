# A backend of our own

IndustryBridge Ultra gets its own Supabase project. The backend of `industrybridge-platform` and `industrybridge-prototype`
was handed in for a competition and must not change, so both scripts here refuse to touch it.

**State on 27 December 2026:** the scripts are tested on an empty database in memory. They have not run on a real Supabase
project yet, and the website still uses the shared backend.

1. Make a new, empty project at [supabase.com/dashboard](https://supabase.com/dashboard) (region Singapore). Its reference is
   the 20 letters in its address.
2. Make an access token at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens).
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
