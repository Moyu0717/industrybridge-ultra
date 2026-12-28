# University Agent (demo)

A small agent network of its own that helps a factory with a technical problem: it finds researchers at Malaysian
universities who published on it, shows the paper, and suggests a small first test.

**This is a demo by the IndustryBridge team. No university runs it or has joined.** It reads public records of papers. It
shows what a university could publish itself: the same files, on the university's own website.

| Agent | Does | Tools |
| --- | --- | --- |
| `research_liaison` | at most 3 researchers, each with a paper, and a first test | MCP `ib-research` → `find_researchers` (read only) |

## Where it has to be published

On a website with **another host name** than IndustryBridge (`moyu0717.github.io`). The browser runtime treats files from
our own host as our own agents, so there would be no bridge, no pass and no trust check.

In industrybridge-ultra the address is in `agents/links.json` and `agents/passes.json`: `https://ib-university-demo.github.io/university-agent/university_agent`.
That is a repository called `university-agent` with these files at the top and GitHub Pages turned on. Until it is
online the trust check says that the site did not answer, and the agent waits outside.

The source of these files is `peers/university-agent/` in [industrybridge-ultra](https://github.com/Moyu0717/industrybridge-ultra).

Every change of these files makes the trust check red until the new files are reviewed and pinned (`docs/`, ib-trust).

## What it gets and what it does not

| Gets | Never gets |
| --- | --- |
| Problem, method, a Malaysian state. The visitor sees and can change each line | Login, contact details, the chat, amounts, figures |

Company names are left out when they are written with Sdn Bhd, Berhad and so on, or after "we are" or "our customer". No
code can know every name, so the visitor sees the card before anything goes.

## The papers

`find_researchers` asks OpenAlex, and Crossref when OpenAlex does not answer. Without a free `OPENALEX_API_KEY` the shared
OpenAlex budget is often used up. People who took their card off IndustryBridge are not named. Whether somebody has time,
and the price, is always left open.
