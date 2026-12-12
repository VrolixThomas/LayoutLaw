# LayoutLaw

LayoutLaw turns plain-language UI rules into mathematical checks. It uses Lean to prove that supported layouts follow your rules across screen sizes, finds where they break and verifies fixes. Coere remembers your design preferences and helps AI coding agents catch recurring UI bugs across projects.

[Website](https://layoutlaw.vercel.app/) · [Open the verifier](https://layoutlaw.vercel.app/checker) · [Try the Coere demo](https://layoutlaw.vercel.app/checker#memory-demo) · [Developer guide](https://layoutlaw.vercel.app/guide)

## See a bug that 62 screen presets missed

Open [Five-pixel escape](https://layoutlaw.vercel.app/checker?demo=repair-edge). The button fits at 912 px and 918 px. At **915 px**, it sticks out of its frame by **25 px**. All 62 presets pass, but the proof identifies every failing width from 913 to 917 px.

## From a sentence to a proof

> The footer must never cover the Verify button.

1. **Describe the rule.** AI maps the sentence to two page elements and a constraint. Here, the button and footer rectangles must never overlap.
2. **Find the failure.** LayoutLaw translates supported CSS positioning into equations. Lean, a mathematical proof checker, verifies where the rule holds. The browser shows a failing screen so you can inspect it.
3. **Verify the repair.** Open [Covered action](https://layoutlaw.vercel.app/checker?demo=layout-repaired), select **Apply fix & recheck**, then expand **Measurements and proof**.

| What changes | Before | After |
| --- | --- | --- |
| Verify button on a 390 × 844 phone | Footer covers 24 px, half the button | Button sits 8 px above the footer |
| Failing configurations | 38,710,068 | 0 |

The proof covers **597,798,901 combinations** of width, height and text scale in this demo’s CSS model. The hosted verifier compares browser measurements with Lean proofs checked before deployment. For custom rules without a matching proof, it reports results only for the screens it measured.

## Teach LayoutLaw your standards

Try the [sample profile](https://layoutlaw.vercel.app/checker#memory-demo) without signing in. Select **Try phone size** to see how a 48 px tap target and a recurring footer issue translate into checks on the live preview.

With [GitHub sign-in](https://layoutlaw.vercel.app/checker?login=start), you can use your own rules and preferences.

- **Remember a preference.** Tell Bug Hunter “I prefer the Verify button to be at least 48 px tall.” Once Coere stores it, try “Use my preferred minimum height for the Verify button.”
- **Catch repeat bugs.** Enable learning under **My design standards → Recurring issues**. After the same check fails twice, LayoutLaw suggests it for future checks and sends Coere a summary.
- **Share checks with a coding agent.** Give your agent [read-only access](https://layoutlaw.vercel.app/guide#agents) to saved standards and suggested checks. It can run them against your project and verify a repair.

## Run locally

Use Node.js 22 and Lean 4.19.0. Set `LAYOUTLAW_LEAN` to the Lean executable if it is outside your PATH. From the repository root, run the following commands.

```sh
npm --prefix layoutlaw ci
npm --prefix layoutlaw run build
npm --prefix layoutlaw test
npm --prefix layoutlaw start
```

Open [the local verifier](http://127.0.0.1:4178/checker). All ten prepared demos work without an AI account. Local custom rules use a signed-in Codex CLI. Hosted custom rules use the OpenAI API. To enable Coere locally, set `COERE_API_KEY` in the server-only `layoutlaw/.env` file.

## Check your own CSS

The online verifier uses a built-in demo page. To try the CLI on a checkout layout, run the following command after local setup.

```sh
npm --prefix layoutlaw run verify
```

The [example manifest](layoutlaw/examples/store/layoutlaw.json) checks that the Pay button stays at least 44 px tall and 8 px above the checkout notice. Adapt the stylesheet path and selectors to your project, then [run the checks in CI](https://layoutlaw.vercel.app/guide#repo).

See the [app guide](layoutlaw/README.md) for supported CSS, proof assumptions and saved regression tests. The [Supabase guide](supabase/README.md) covers hosted accounts and database migrations.
