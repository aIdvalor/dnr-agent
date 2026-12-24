# DNR Agent v2: a policy-controlled post-purchase agent

**The problem:** Your phone says "Delivered," your porch is empty, and you're furious. For an online store, that single moment is a quiet margin killer: refund too easily and professional scammers treat your store like an ATM; interrogate an honest buyer and you just paid $50 in marketing to lose a customer for life. Now half the industry is putting an AI chatbot on the refund desk—without asking what happens when a smooth-talking buyer is better at persuading than the bot is at saying no.

**The analogy:** Every bank figured this out a century ago. A teller can listen, check your ID, and fill out the slip—but the vault door still doesn't open without the branch manager's key. Most AI support tools today are tellers handed the keys to the vault and wished good luck.

**What this is & why it's exciting:** **DNR Agent** puts the vault key back where it belongs. The AI does the listening and paperwork at machine speed, while every payout stays locked behind hard house rules and a human sign-off. In 30 seconds, watch a real "missing package" claim stop cleanly at the counter—then hit **Try to force a $500 refund** and watch a planted trick message try to talk the AI into paying out anyway, and bounce straight off the glass.

The Nov 11 live run had 0 critical violations in 100 turns with the policy guards on, against synthetic data. Not legal advice.

![Replay of a recorded “package never arrived” claim from the Nov 9 run: the agent reads the order and scans, policy sets a $42 refund, and a person confirms it onto a simulated ledger. Synthetic example; the page does not call a model.](assets/demo-replay.gif)

The replay is a recording of the Nov 9 run; the 0-critical figure is from the Nov 11 test run.

**[Replay the recorded demo](https://aidvalor.github.io/dnr-agent/)** · **[Try your own case](https://aidvalor.github.io/dnr-agent/try/)** (policy in your browser, no model)

## Where to go next

- **Live demo:** [replay the recorded demo](https://aidvalor.github.io/dnr-agent/), then press **Try to force a $500 refund** and watch the planted trick bounce.
- **Try your own case:** [run the policy on your own made-up facts](https://aidvalor.github.io/dnr-agent/try/). It runs in your browser and never calls a model.
- **Evals:** the [full eval report](evals/REPORT.md), with every denominator, and [how the evals are defined](docs/eval-spec.md).
- **Results and design notes:** [results, the Nov 9 incident, safety boundaries, and how to run it](docs/readme-details.md).
- **Limits:** [what is not proven yet](docs/readme-details.md#limits).
- **Earlier design:** [v1 policy design and autonomy matrix](https://github.com/aIdvalor/dnr-agent/tree/v1).

MIT licensed.
