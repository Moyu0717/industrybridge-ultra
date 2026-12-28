# The phone: an AI calls the expert, and you can hang up on it

![The phone page: four agents at their desk, a phone in the middle of a call, and the panel with everything they did](../docs/pictures/phone.webp)

**A factory has a problem. The person who could solve it does not read the email.** So the factory presses "Ask by phone",
and an AI calls the expert, tells the problem in two sentences, answers questions, hears a price, reads it back and sends
it after a clear yes. The factory watches every step and can end the call with one switch.

- **Try it in the browser, no account and no phone needed:** https://moyu0717.github.io/industrybridge-ultra/phone/
  Press "Let it ring", pick up, and be the expert. Speak or type.
- **As the company:** https://moyu0717.github.io/industrybridge-ultra/index.html?trial=company#offers, then "Ask by phone".

- **From a photo to a price:** https://moyu0717.github.io/industrybridge-ultra/take/ joins the photo, the University
  Agent on another website, the expert search and this call. A person decides what crosses the bridge and whether to call.
  Only a made-up expert is called there.

When the free AI is used up during a call on the screen, simple rules (`rules.js`) understand prices, times, a yes and a no,
and the phone says so.

The call in the browser runs the same agents, the same rules and the same steps as a call through Twilio. The page only
stands in for the telephone network, the database and the mail.

## Four agents, one call

| Agent | When | What it does | What it never gets |
| --- | --- | --- | --- |
| Brief writer | before | puts the problem into two or three spoken sentences | the company's name, the expert's lowest price |
| Caller | during | says that it is an AI, asks for the person, answers from the brief, reads every price back | the company's name, its budget, the expert's lowest price |
| Checker | before a price is sent | a second model reads the last lines: did the person say this price, and yes? | the brief, the lowest price |
| Note writer | after | a short note for the company | the lowest price, a phone number |

Each one has a switch. Without the Checker no price is sent by phone. Turning the Caller off means "hang up now": it says
one sentence and ends the call.

## When the call goes another way

"Actually, I am overseas next week. But my colleague specialises in PCB inspection." The Caller does not go back to its
question about the price. It notes when the expert is away, asks if they would introduce the colleague, and only after a yes
asks roughly what a first consultation costs. That number is read back and checked like a price, and it reaches the company
as **an estimate, not an offer**. The colleague's name is not written down and nobody calls them: they have not agreed to
anything yet.

If nobody says a word, the Caller asks once if somebody is there, and then says goodbye. When no AI model has time during a
real call, simple rules understand a price, a time, a question or a colleague.

## What the AI cannot do, because it is code and not a prompt

- It only calls people who gave their number themselves, ticked the box, and proved the number by calling us and typing a
  code. They choose the hours. "Do not call me again", said on the phone, switches calls off at once.
- It says nothing about the problem until the person confirmed who they are. It never says the company's name.
- A price counts only when there is a number in what the person just said. It is read back, needs a yes, and goes through
  the same database function as every other offer, with the lowest price that the expert saved. When it is too low, the
  expert hears it. The company sees "The price is still open", the same line as after a no.
- An answering machine hears nothing: we hang up.
- Nothing is binding. A person has to accept the offer on the website.
- One talk a day per problem, three calls a day per person, 40 a day in total.
- The words of a call are deleted when it ends. The outcome stays: price, weeks, time, questions, note.
- While the site is in demo mode, a call can only ring the phones of our own team, whoever is on the shortlist.

## The other direction: the hotline

Anyone can call the number and ask about funding, past hackathons, experts or companies. The AI looks it up in our public
lists and reads the answer. It says a code of six digits: type it on the phone page and watch your own call, with every
search it makes. The code works once.

## How it is built

```
 "Ask by phone"                                              phone page or price talks
      |                                                               ^
      v                                                               | one line for each step, no words of the call, no number
 ask_by_phone()  checks the yes, the hours, the limits         watch_run(run, token)
      |                                                               |
      v                                                               |
 Brief writer --> Twilio Calls API --> phone rings --> ConversationRelay <--> Caller --> Checker --> make_offer()
                                          |                                                   |
                             answering machine: hang up                          Note writer --> mail, price talks
```

| File | What it is |
| --- | --- |
| [`supabase/functions/voice`](../supabase/functions/voice/index.ts) | the door for Twilio (every request is checked with its signature) and for the website |
| [`_shared/voice.ts`](../supabase/functions/_shared/voice.ts) | the ConversationRelay session: sentences while the model still writes, talking over the AI, going on after a dropped connection |
| [`_shared/ask_call.ts`](../supabase/functions/_shared/ask_call.ts), [`_shared/phone_out.ts`](../supabase/functions/_shared/phone_out.ts) | the four agents, and the way of a call from the press to the mail |
| [`_shared/watch.ts`](../supabase/functions/_shared/watch.ts) | the lines on the panel, and the switches |
| [`20261223400200_watch_runs.sql`](../supabase/migrations/20261223400200_watch_runs.sql), [`20261223400300_ask_by_phone.sql`](../supabase/migrations/20261223400300_ask_by_phone.sql) | who may call whom, and when |
| `line.js`, `agents.js` | the same call on the screen. `agents.js` is built from the server's code by `trial/tools/build-agents.mjs`, and a test fails when the two differ |
| `page.js`, `room.js`, `handset.js` | the phone page |
| `site.js`, `watch.js` | "Ask by phone" on the website, and the panel (the room and the panel are shared with the jury: `agents/desk-room.js`, `agents/run-watch.js`) |

## Test it

```
python3 -m http.server 8099                     # in the root of the repository
node phone/test/phone.e2e.mjs                   # the phone page (needs Playwright)
node phone/test/site.e2e.mjs                    # "Ask by phone" and "Phone calls" on the website
deno test -A supabase/functions/tests/ask_call.test.ts supabase/functions/tests/voice.test.ts
cd supabase/tests && node ask_by_phone_sql.test.mjs ../migrations
```

How to connect a real number: [supabase/functions/README.md](../supabase/functions/README.md#voice-phone-line-twilio-voice-ai-hackathon).

## New since 1 December 2026

The platform and its price talks are older. New for this: the phone line itself, the outgoing call with its four agents, the
consent and the limits, the panel with the switches, the code to watch your own call, the call on the screen, and the
phone page.
