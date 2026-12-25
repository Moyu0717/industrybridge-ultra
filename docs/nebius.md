# Nebius Token Factory in IndustryBridge

Two places on the platform use open models on [Nebius Token Factory](https://tokenfactory.nebius.com): the picture a company
takes of its problem, and the jury that reads what student teams hand in. In both you see every agent work, and you can
turn each of them off.

**Try it, no account needed:** open https://moyu0717.github.io/industrybridge-ultra/ and press "Try it without an account".
As the company: *Post a new problem*, then *Start from a photo*. As the organiser: *Jury panel*, then *Ask the AI jury*.

## Start from a photo

A line leader sees the defect, but writing it down for a stranger is another job. So the company takes a picture, and three
agents write the first draft of the problem.

<img src="pictures/photo.webp" width="420" alt="The form for a new problem: a picture of a circuit board, the three agents with their switches, and the draft they wrote">

| Agent | Sees the photo | Does |
| --- | --- | --- |
| Looker | yes | writes down what is visible, and what it is not sure about |
| Writer | no | writes the draft from these notes and the company's own sentence, and asks what a photo cannot show |
| Checker | yes | strikes out every line that the photo does not show and the company did not say |

- All three run on `nvidia/Nemotron-3.5-Super-VL`, called directly at `api.tokenfactory.nebius.com`.
- The Writer never gets the photo, so it cannot describe a person in it. The Looker may not describe people or copy names,
  numbers or labels, and code takes out what looks like an address, a phone number or a serial number.
- The browser makes the photo smaller first. That also drops the place and the time a phone writes into the file.
- The photo is held in memory for these calls and is not saved or logged.
- A short clip works too, up to a minute. The browser takes four moments out of it and puts them into one picture. The clip
  and its sound never leave the browser. The agents then also say what changes from one moment to the next.
- Turn the Checker off and the draft is marked as not compared. Turn the Writer off and you get the notes. Turn the Looker
  off and nothing happens.
- A person reads and changes the draft, answers the questions, and posts it. Text that was already typed stays.

Code: [`_shared/photo_brief.ts`](../supabase/functions/_shared/photo_brief.ts), [`photo-brief/`](../supabase/functions/photo-brief/index.ts), [`photo-brief.js`](../photo-brief.js).

## A jury that does not think alike

Five judges on one model share its habits. So each seat has a model of its own, and the largest one is in the chair.

<img src="pictures/jury-desk.webp" width="560" alt="Five judges and a chair at one desk with their score cards, and a switch for each of them below">

| Seat | Model | Asks |
| --- | --- | --- |
| Sponsor | `deepseek-ai/DeepSeek-V4.1-Flash-1017` | would a company pay for it? |
| Technical | `Qwen/Qwen3.8-27B` | is it built well? |
| UX | `nvidia/Nemotron-3.5-Super-VL` | can people use it? |
| Social impact | `zai-org/GLM-5.3-Flash` | who does it help? |
| Malaysia | ILMU, a Malaysian model that is not on Nebius | does it fit Malaysia? |
| Chair | `nvidia/Nemotron-3-Ultra-550b-a55b` | weighs the reasons and writes the verdict |

1. Each judge scores alone and holds up its score.
2. Each reads what the others wrote, and keeps or changes its score once.
3. The chair writes the verdict. Opinions that differ stay in it, and code adds a judge that is four or more points away.

The organiser can turn a judge off at any moment: its score no longer counts, also when it was already given, and the
others do not get to read it. The database keeps at least three judges. Without the chair there is no verdict. The jury only
advises: a person decides.

Code: [`_shared/agents/jury.ts`](../supabase/functions/_shared/agents/jury.ts), `JURY_NEBIUS` in [`_shared/llm/config.ts`](../supabase/functions/_shared/llm/config.ts), [`jury-room.js`](../jury-room.js), [`20261223400400_watch_jury.sql`](../supabase/migrations/20261223400400_watch_jury.sql).

## When Nebius is used, and when not

| Function secret | Without it |
| --- | --- |
| `NEBIUS_API_KEY` | everything runs on the free models we had before |
| `NEBIUS_PRIMARY=on` | the key is there, but Nebius is not asked first |
| `NEBIUS_ZDR=on` | photos, private entries and briefs do not go to Nebius. Set it only after Zero Data Retention is on in the Token Factory console |

A third way is a backend of its own where only Nebius is called: `NEBIUS_ONLY=on`, with the agents in a container on Nebius.
[nebius/README.md](../nebius/README.md) says how.

Every call goes straight to Token Factory, with no router of another company in between. When a Nebius model does not answer,
the next one in the list is a free model that does not train on the text, and the score card says "substitute". The Jira app
keeps its own models.

**State on 25 December 2026:** the code and its tests are here, and the key is not set yet. Until then the trial plays back
answers from the free models, and names the model of each answer. The three photo agents were tried with a real model that
can see (Qwen3.8-27B): it struck out the three mistakes we planted in a draft, and copied no name, number or instruction from
a label in the picture. The Nebius models above have not judged or read anything yet.

## Test it

```
deno test -A supabase/functions/tests/photo_brief.test.ts supabase/functions/tests/jury.test.ts supabase/functions/tests/nebius.test.ts
cd supabase/tests && node watch_jury_sql.test.mjs ../migrations
python3 -m http.server 8099                                        # in the root of the repository
ONLY=photo,organiser node trial/test/trial.e2e.mjs                 # needs Playwright
```
