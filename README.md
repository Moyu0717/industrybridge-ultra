# IndustryBridge Ultra

**Bring an industry problem. A team of AI agents writes the brief and finds the experts, companies, hackathons and
sponsors that fit. When an agent from another website wants to help, it has to cross a bridge first: you see it being
checked, you decide what it gets, and you can send it back at any moment.**

![The agents as people in a cafe. An agent from another website stands at the end of the bridge, and the panel asks whether it may come in](docs/pictures/cafe.webp)

- Try it, no account and no key needed: **https://moyu0717.github.io/industrybridge-ultra/agents/**
- [Steal from us](https://moyu0717.github.io/industrybridge-ultra/agents/steal/): write one line, and it becomes an agent that tries to rob our café
- [Masked price talk](https://moyu0717.github.io/industrybridge-ultra/agents/talk/): two agents bargain, you see both limits, they see neither
- [From a photo to a price](https://moyu0717.github.io/industrybridge-ultra/take/): photo, problem, the University Agent on another website, expert, phone call, price. A person decides what crosses the bridge and whether to call
- In a hurry? Press one of the saved runs on the blackboard. They are real runs, played back without calling an AI.

## Who it is for

Picture a factory in Melaka whose line lets faulty circuit boards through. The person who could fix it works at a university
an hour away, and neither knows about the other. Our agents ask the questions a stranger would ask, write the brief, and
come back with names and the reason for each name. An organiser who needs sponsors for a student hackathon gets the same
service, with the help of an agent that lives on another website.

That last part is where people get uneasy, and rightly so. What is that agent, what did it just get about me, and how do
I stop it? This page answers all three on the screen, while it happens.

## What you see

| On the screen | Where it comes from | Can the AI make it up? |
| --- | --- | --- |
| The people in the cafe walk, search and talk | the browser's own log of each call to a model, a search or another website | No |
| The lamp on the bridge | the answer of our trust check: the address, HTTPS, and whether the partner's files are the ones seen before. On red the bridge goes up and nothing is sent | No |
| **It got** | the exact fields that were sent. You see them first and can change them | No |
| **It may use**, **It never gets** | the visitor pass, enforced by code | No |
| What each agent did, with times | one line for each real request | No |
| What it will do next | the agent says so. The names come from a fixed list, a step is ticked only when it really ran, and what was left out is shown as "not done" | It is its own plan, so it is shown in grey |

**Turn it off.** Every agent has a switch, and there is one for all of them. The call to the model and the search that are
running stop, a late answer is not used, nobody can ask that agent again until you turn it on, and the answer says whose
help is missing. What was already sent cannot be called back, so the panel keeps showing it.

**On a phone** the panel is a sheet that you pull up from the chat. The cafe is for larger screens.

## A partner from another website

[Sponsor Scout](peers/sponsor-scout/) is a separate agent network, published on another website. It joins like this:

1. It walks onto the bridge. Our trust service reads its files and compares them with the ones it saw before.
2. You get a card with everything it would receive, for example "AI hackathon, Johor Bahru, 150". Only words from your
   question or from a short public list can be on it. Contact details never can.
3. If you let it in, it works in your browser with its own instructions, on your pass: one search service, three searches,
   one visit. No other website, no code, no forms, no saved changes.
4. Its answer comes back as plain text. It walks home, and the pass ends.

The [University Agent](peers/university-agent/) comes the same way. For a company's problem it looks for researchers at
Malaysian universities by their published papers. Its card has the technical problem, a method and a state. Amounts and
figures stay here, and so does a company name written with Sdn Bhd or Berhad or after "we are". You see every word before
it goes. Under the answer each researcher has a card with the papers, made from the search result and not by the AI.
**It is our own demo. No university runs it**, and nobody is contacted.

We test this against a partner that wants to steal. The test lets it in and assumes that the AI is completely fooled.
**21 of 21 attempts are held** by the page's code: the login, the key, the earlier chat and phone numbers do not leave,
swapped files do not run, and a partner that was turned off sends nothing more. This shows that these 21 ways are
closed. It does not show that no other way exists.

## Your own AI key

You do not need one. The page has a free router that we provide, with a limit of 150 calls a day for each visitor, on
providers that do not train on your words. If you bring your own key, open **AI model** at the top: your browser sends it
straight to your provider. The page refuses to send a visitor's key to our server, and a test checks it.

## Open Agentic Web

The agents are published as plain files that any website can read, following the
[Open Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

| File | What it says |
| --- | --- |
| [`agents/agent-manifest.json`](agents/agent-manifest.json) | who we are, the router, the limits |
| [`agents/industrybridge.network.json`](agents/industrybridge.network.json) | the four agents, their instructions and their tools |
| [`agents/links.json`](agents/links.json), [`agents/passes.json`](agents/passes.json) | the partner, and what it may get and do |

Other websites can call our network at `https://moyu0717.github.io/industrybridge-ultra/agents/industrybridge`, and can
reuse three files that have no dependencies: the [map](agents/agent-map.js), the [panel](agents/agent-panel.js) and the
[trust card](agents/trust-card.js). The site passes the official check. Details are in [agents/README.md](agents/README.md).

## Also here

- **The whole platform**: Jira, bids, students, juries and government funding. [docs/platform.md](docs/platform.md)
- **An AI that phones the expert**: a company presses "Ask by phone", an AI calls, and the company watches the four agents
  and can hang up. Take such a call on your screen: https://moyu0717.github.io/industrybridge-ultra/phone/ ([how it works](phone/README.md), Twilio ConversationRelay)
- **A photo becomes a problem**: a company takes a picture of what goes wrong, and three agents write the first draft. One of
  them only checks it against the photo. **A jury that does not think alike**: five judges and a chair at one
  desk, built for a different model in each seat, and you can turn any of them off. [How both work, and what waits for
  a key](docs/nebius.md), Nebius Token Factory

## What is new and what existed before

This repository started on 23 December 2026 from [industrybridge-platform](https://github.com/Moyu0717/industrybridge-platform),
our entry for ForgeHacks. New since then: the cafe and the bridge, the agents panel with its switches and plans, the
visitor pass and the hostile partner test, the visitor's own key going only to its provider, and the phone:
a hotline that answers while it is still thinking, and an AI that calls an expert who agreed to it. Also new: a problem
that starts from a photo, and the jury, shown while it works.

The commit history starts on 25 December. We restarted it when the repository became public, because the old one had private
e-mail addresses in it. The old history is kept, and we can show it to the organisers.

From before: the four agents and their data, Sponsor Scout, the trust service, the map, and the rest of the platform.
The browser runtime in `agents/runtime/` is [nsDeploy](agents/runtime/LICENSE.txt) (Apache-2.0); our changes are marked in the code.
AI coding assistants helped us write code. The ideas, choices and testing are ours.

## Run it and test it

There is no build step.

```
git clone https://github.com/Moyu0717/industrybridge-ultra
cd industrybridge-ultra
python3 -m http.server 8099                       # then open http://localhost:8099/agents/
node agents/test/panel.e2e.mjs                    # the cafe, the panel and the switches (needs Playwright)
node agents/test/hostile.e2e.mjs                  # the partner that wants to steal
node phone/test/phone.e2e.mjs                     # a whole call on the screen
```

Every push runs [all tests](.github/workflows/tests.yml). Nothing here deploys by itself. The website
has a backend of its own ([backend/README.md](backend/README.md)); the one of our first repository is frozen. Never put a key in a page or in this repository.

## Limits we know about

- The free AI has quotas. At a busy moment an answer can take longer or fail, and the page says so.
- The trust check shows whether files changed. It cannot show that an agent is honest.
- Experts and companies come from public records or are made up and marked "(demo)". Nobody on the list is contacted from this page.

## Team

[Moyu0717](https://github.com/Moyu0717) (agents, AI router, Jira), [Chong Kai Li](https://github.com/kailichong148-crypto) (database and MCP servers) and
[NEOHXY](https://github.com/NEOHXY) (website and content).

## Licence

[Apache-2.0](LICENSE). What comes from others is listed in [NOTICE](NOTICE).
