# The agents on Nebius

Our agents can run in one container on [Nebius Serverless AI](https://docs.nebius.com/serverless/overview) and think with
models at [Nebius Token Factory](https://tokenfactory.nebius.com). A Supabase project of its own keeps the data and the logins.

```
website (GitHub Pages)
   │  asks an agent                          │  reads and writes data, logs in
   ▼                                         ▼
Nebius Serverless AI: one container   ──►  Supabase: Postgres, access rules, logins, files
   │  ten functions + the job worker
   ▼
Nebius Token Factory: every model        Tavily: web search
```

**State on 25 December 2026:** the container builds, starts and answers here and in our tests. It has not run on Nebius yet:
that needs an account and the new Supabase project. The website uses the Supabase project in [backend/README.md](../backend/README.md), whose functions run on Supabase.

## Why this split

- Nebius runs containers and models. It has no ready-made login for the users of a website, and our access rules live in Postgres.
- The rules of the Nebius AI Builder Hackathon ask that hosted models are called at Token Factory directly, and that the core
  AI work runs on Nebius when it runs in a cloud.
- The Jira app and ForgeHacks keep the backend they were handed in with. Nothing there changes.

## What is in the container

[`server.ts`](server.ts) loads the functions from [`supabase/functions`](../supabase/functions) as they are and gives each one
the address it has on Supabase, `/functions/v1/<name>`. It also looks for waiting jobs every 15 seconds, which pg_cron does on
Supabase. `llm-ping` and `jira-bridge` are left out: the first is a tool for us, the second belongs to the Jira app.

The container needs about 35 MB of memory at rest, writes no files and starts no programs.

```
docker build -f nebius/Dockerfile -t industrybridge-agents .
docker run --read-only -p 8080:8080 --env-file agents.env industrybridge-agents
curl http://localhost:8080/health
deno test --allow-all nebius/        # no keys, no network
```

## Only Nebius

With `NEBIUS_ONLY=on` the router calls no other company's model, whatever an agent asks for and whichever other keys are there:

| Work | Models, in this order |
| --- | --- |
| chat agents | Nemotron 3.5 Super VL, DeepSeek V4.1 Flash, Nemotron 3.5 Lightning |
| private briefs | Nemotron 3.5 Super VL, DeepSeek V4.1 Flash, Qwen3.8-27B |
| photos and clips | Nemotron 3.5 Super VL, Qwen3.8-27B, GLM-5.3 Flash |
| the jury | six models of five makers ([docs/nebius.md](../docs/nebius.md)); the Malaysian judge moves from ILMU to Kimi K3.1 Pro |
| finding experts | Qwen3-Embedding-8B, cut to 1,024 numbers |
| finding companies on the web | Tavily searches, Nemotron 3.5 Lightning reads the results |
| posters | no model: Token Factory has none that draws, so the backgrounds that our code draws stay |

## Settings

| Name | What it is |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | the new Supabase project |
| `WORKER_SECRET` | any long random text. The worker asks itself with it |
| `NEBIUS_API_KEY` | Token Factory |
| `NEBIUS_ONLY` | `on` |
| `NEBIUS_ZDR` | `on`, but only after Zero Data Retention is on in the Token Factory console. Without it private work waits and is not sent anywhere |
| `TAVILY_API_KEY` | web search. Without it the search for companies says that it is busy |
| `FUNCTIONS_URL` | `https://<address of the endpoint>/functions/v1`, for the phone line and the auditor |
| `DEMO_MODE`, `DEMO_INBOX`, `BREVO_API_KEY` | as before: mails only go to our own inbox |
| `WORKER_EVERY_S`, `PORT` | 15 and 8080 |

Keys go into Nebius SecretStash and the Supabase settings, never into this repository, a chat or the image.

## Setting it up

1. A new Supabase project. All files in `supabase/migrations`, oldest first, then the demo data. In `app_settings` the row
   `functions_url` gets the address of the endpoint, so that the database calls Nebius. No pg_cron job for the worker.
2. The image goes to a container registry. A Serverless AI endpoint with the smallest CPU machine (2 vCPU, 8 GiB), one HTTP
   port 8080, and the settings above as secrets.
3. `functions` in [`supabase-config.js`](../supabase-config.js) and the addresses in `agents/` get the new address.
4. `embed.experts` as a job, so that every expert gets a vector from Nebius.

**Cost:** the [price list](https://docs.nebius.com/compute/resources/pricing) says $0.015 for a vCPU and $0.0045 for a GiB of
memory per hour. The smallest machine is about $0.066 an hour, $48 for a month. The judges need it from 12 March to 10 April.
Stopped, it costs nothing.
