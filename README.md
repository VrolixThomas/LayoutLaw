<div align="center">

<a href="https://layoutlaw.vercel.app/"><img src="docs/images/layoutlaw.svg" width="82" height="82" alt="LayoutLaw home"></a>

# LayoutLaw

**AI builds it. LayoutLaw proves it.**

[**Try the live verifier →**](https://layoutlaw.vercel.app/checker) · [Website](https://layoutlaw.vercel.app/) · [Coere demo](https://layoutlaw.vercel.app/checker#memory-demo) · [Developer guide](https://layoutlaw.vercel.app/guide)

</div>

LayoutLaw turns plain-language UI rules into mathematical checks. It uses Lean to prove that supported layouts follow your rules across screen sizes, finds where they break and verifies fixes. Coere remembers your design preferences and helps AI coding agents catch recurring UI bugs across projects.

> The footer must never cover the Verify button.

<table>
  <tr>
    <td width="50%"><img src="docs/images/footer-before.png" width="100%" alt="Before the fix, the footer covers the bottom 24 pixels of the Verify button on a 390 by 844 phone."></td>
    <td width="50%"><img src="docs/images/footer-after.png" width="100%" alt="After the fix, the entire Verify button is visible with 8 pixels of clearance above the footer."></td>
  </tr>
  <tr>
    <td><strong>38,710,068 failing configurations.</strong><br>The rule breaks at widths of 320–419 px and 640–767 px.</td>
    <td><strong>0 failing configurations.</strong><br>The button now clears the footer at every modeled size.</td>
  </tr>
</table>

[**Reproduce this bug**](https://layoutlaw.vercel.app/checker?demo=layout-repaired) and select **Apply fix & recheck**. You can try all ten built-in examples without an account.

## From a sentence to a proof

1. **Describe your rule.** AI translates “must never cover” into a constraint. The rectangles around the Verify button and the footer must never overlap.
2. **Find the failure.** LayoutLaw translates supported CSS positioning into equations. Lean, a mathematical proof checker, verifies exactly where the rule fails. The browser renders a failing screen for inspection.
3. **Check the repair.** LayoutLaw positions the button relative to the footer’s height. Expand **Measurements and proof** to compare the results, then **Save as test** to catch regressions.

[![Bug Hunter showing the rule, the 24 px overlap, the suggested fix and the phone preview](docs/images/bug-hunter.png)](https://layoutlaw.vercel.app/checker?demo=layout-repaired)

**What the proof covers.** This example models 597,798,901 combinations of width, height and text scale. The hosted verifier compares browser measurements with Lean proofs checked before deployment. For custom rules without a matching proof, it reports results only for the screens it measured.

## Two more demos to try

<table>
  <tr>
    <td width="50%"><a href="https://layoutlaw.vercel.app/checker?demo=repair-edge"><img src="docs/images/five-pixel-escape.png" width="100%" alt="At 915 px, the action button extends 25 px outside its frame."></a></td>
    <td width="50%"><a href="https://layoutlaw.vercel.app/checker#memory-demo"><img src="docs/images/coere.svg" width="100%" alt="Example of Coere recalling a 48 px minimum height from a request that leaves out the number."></a></td>
  </tr>
  <tr>
    <td valign="top"><a href="https://layoutlaw.vercel.app/checker?demo=repair-edge"><strong>The bug 62 screen presets missed →</strong></a><p>The button fits at 912 px and 918 px. All 62 presets pass. The proof catches the five widths in between, from 913 to 917 px.</p></td>
    <td valign="top"><a href="https://layoutlaw.vercel.app/checker#memory-demo"><strong>Try the Coere sample profile →</strong></a><p>Select <strong>Try phone size</strong> to see a 48 px tap target and a recurring footer issue checked against the live preview. The profile uses sample data.</p></td>
  </tr>
</table>

## Teach LayoutLaw your standards

[Sign in with GitHub](https://layoutlaw.vercel.app/checker?login=start) to try these features with your own preferences.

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
