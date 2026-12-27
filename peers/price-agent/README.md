# Price Agent

An agent that bargains for an expert. It is published as three files, like [Sponsor Scout](../sponsor-scout/), and comes to
the page [Masked price talk](../../agents/talk/) over the bridge: trust check, visitor pass, one visit.

- It never knows its owner's lowest price. The price table of the page has it in a sealed envelope and only answers
  "allowed" or "your price stays".
- It chooses a move (`hold`, `small_step`, `big_step`, `accept`) and writes one line. The table works out every price.
- It has no server, no key and no router of its own.

**To let it really come from another website**, copy this folder to a site of its own, for example
`https://neohxy.github.io/industrybridge-prototype/peers/price-agent/`, and open
`agents/talk/?agent=https://neohxy.github.io/industrybridge-prototype/peers/price-agent/price_agent`. Until then the page
holds these files itself and says so.
