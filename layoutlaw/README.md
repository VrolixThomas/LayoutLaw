# LayoutLaw responsive demo

Open [the LayoutLaw landing page](http://127.0.0.1:4178/), [the rule checker](http://127.0.0.1:4178/checker) or [the developer guide](http://127.0.0.1:4178/guide). From this repo, run `npm --prefix layoutlaw ci`, `npm --prefix layoutlaw run build` and `node layoutlaw/server.mjs`. The checker also requires Lean 4.19.0 on PATH, in the prototype cache or selected with `LAYOUTLAW_LEAN`. Run the tests with `npm --prefix layoutlaw test`.

## Play Layout Hunt

The [workbench](http://127.0.0.1:4178/checker) opens on the [demo site](http://127.0.0.1:4178/demo) with ten hidden layout flaws. Try a rule in your own words, inspect the highlighted elements, step through failing sizes and activate the preview repair. Each distinct defect counts once. Findings and repairs persist in local browser storage until reset. The standalone site shows the original version.

The local server checks for a Codex CLI signed in with ChatGPT. Each new free-form request uses that account’s Codex allowance. It sends the rule and a short catalog of demo element names to a read-only ephemeral Codex process. The output is a constrained expression over element measurements. Review its readback and formula in the proof inspector. The **Need a hint?** and **Use this rule** path supplies a prepared expression locally. Rechecks reuse the interpreted rule. The preview repairs are reversible CSS variants.

## Keep a rule as a test

After a check, choose **Save as test**. For a passing baseline, apply the preview fix first. With [Supabase configured](../supabase/README.md), sign in by email or choose GitHub when the provider is enabled. Open the email link in the browser that requested it, using the same host and port. The server verifies the callback with PKCE and stores the tokens in encrypted HTTP-only cookies. Local sessions expire when the server restarts unless you configure a persistent session key. Saved rules, last results, run counts and memory IDs stay in Postgres, isolated by the authenticated user ID. No service key is needed by the app.

Without Supabase settings, a local account uses a display name and a randomly generated sign-in key shown once. Keep the key private. Local accounts stay under the ignored profile directory. Enabling hosted accounts leaves local data in place and does not upload it.

The saved constraint and preview variants are rerun against the current demo page. **Run all** repeats every saved test. The hunt score is separate browser-local state. Account history is a convenience for local testing, not an attestation from CI.

**Export tests** writes a versioned JSON file with no account credentials. To verify the demo models in CI, run the following from the repository root after building CSS.

```sh
node layoutlaw/verify-rules.mjs ./layoutlaw.json
```

This command checks proofs against the built-in CSS models. Unsupported or measurement-only rules are inconclusive in the CLI. Rerun those tests in the browser. Rule text may contain private information, so review exports before committing them.

## Use another repo or an AI coding agent

Run `npm --prefix layoutlaw run verify` for a working store checkout. Copy [the example manifest](examples/store/layoutlaw.json) into the target repo, use its actual CSS path relative to the manifest and edit the selectors. Follow [the integration guide](http://127.0.0.1:4178/guide#repo) for the CSS subset. Use `above` with a minimum gap in whole pixels, `minHeight` with a whole-pixel threshold, or `disjoint` without a threshold. All three require a dedicated two-box stylesheet. The optional `fixed` boolean enables the modeled bottom override. An absolute action also needs the fixed `parent` selector.

An agent can add a rule to the manifest before modifying the CSS, run the CLI, repair the CSS at the reported witness, and rerun the same rules. See the [agent instructions](http://127.0.0.1:4178/guide#agents). Use the same command after building CSS in CI. With LayoutLaw checked out next to the target repo, run this from the target repo.

```sh
node ../zerotodemo/layoutlaw/verify-rules.mjs ./layoutlaw.json
```

JSON on stdout includes each rule’s status and any failing screen. Exit 0 means every check proved, 1 means a counterexample, and 2 means invalid input or an inconclusive check. Exit 2 takes precedence. The CLI reads trusted local CSS files and does not render a browser or transmit test data. CI should separately exercise the application to detect changes outside that CSS model.

## Personal standards and agent verification

Use a Supabase account and apply the standards migration. In [My design standards](https://layoutlaw.vercel.app/checker#standards), enter “16px padding, 48px touch targets and a maximum content width of 1200px.” Review the four optional fields, save, then check “Check this website against my usual design standards.” Each row opens the regular checker, including proof scope and test saving.

Optional learning tracks failed browser runs by standard or recognized demo category. Two failures trigger a recommendation, including repeated runs of the same page. Repair toggles are excluded. Saving standards and promoting a recurring issue can each use one shared translation slot and one Coere write. Supabase keeps the exact standards and counters if Forge is unavailable. Coere imports check the 50 newest memories for matching text and typed metadata. Forgetting the profile removes its counts, standards and agent grant. Downloaded copies and separate saved tests remain.

Run the included agent example from the repo root.

```sh
npm --prefix layoutlaw run agent:demo
node layoutlaw/agent.mjs context --profile layoutlaw/examples/agent/layoutlaw.profile.json
node layoutlaw/agent.mjs plan layoutlaw/examples/agent/bindings.json --profile layoutlaw/examples/agent/layoutlaw.profile.json
```

For live use, issue a read-only key under **Connect a coding agent**. Inject it as `LAYOUTLAW_AGENT_KEY` through the agent environment and omit `--profile FILE`. Only the LayoutLaw production origin receives the key. GET `/agent/context` returns the account standards and active recurring suggestions. Keys expire after 30 days and can be replaced or revoked. The CLI keeps CSS local. Project-specific suggestions require mapping to the target UI.

Copy [the bindings](examples/agent/bindings.json) to your project, point to the dedicated CSS and include any extra rules. See the [agent instructions](public/agent-instructions.md). Run `node layoutlaw/agent.mjs check path/to/bindings.json --save` to create a new passing layoutlaw.json alongside it. The CLI refuses to overwrite an existing suite. Run `verify-rules.mjs` on this frozen suite in CI. The model checks whole-pixel declarations in simple, distinct component selectors with min/max-width media queries, or two-box positioning CSS for the gap. It assumes the declarations determine size without browser overrides. Unsupported input exits 2.

## Coere Forge memory

Use Node 22. For local setup, put `COERE_API_KEY` in the ignored `layoutlaw/.env`. A server environment variable takes precedence. Restart the Node server after changing the key. Without a key, free-form checks still work without memory.

With memory enabled, the server requests relevant context for custom rules. On Vercel it awaits the Forge job acknowledgement before responding. The local Codex server submits in the background. Rule evaluation, including saved tests, works independently of Forge. Opt-in learning can separately report a recurring failure.

For a hosted demo, sign in, open **Try a remembered preference** and check “I prefer the Verify button to be at least 48 px tall.” The server waits up to 12 seconds for Forge to extract the preference. Try “Use my preferred minimum height for the Verify button.” OpenAI identifies the operation and targets. The server searches the current Coere profile for a single matching pixel value using validated metadata from explicit preferences. Missing or conflicting values require an explicit number. Older memories without metadata can still supply context for ordinary translations. A normal successful translation costs up to two Forge credits. A recall uses one search and skips the write.

On the local server, a persistent HTTP-only cookie identifies a signed-out browser. The hosted checker requires sign-in for custom rules. A signed-in account has its own separate Coere UUID. Supabase stores the account memory ID when configured. The server stores local accounts and guest profile data in `layoutlaw/.profiles/`. Only the memory UUID identifies the user to Forge. Keep this directory private and persistent. Set `LAYOUTLAW_PROFILE_DIR` to change it. Another browser on this server can sign into the same local account using its key.

**Forget memory** deletes the active memory profile from Forge and rotates its identifier after confirmation. It leaves the account and saved tests intact. Use it before clearing cookies or removing the profile directory, since losing either breaks the link to remote memory. A new custom rule starts fresh. **Reset hunt** only clears game progress.

Run `npm --prefix layoutlaw run coere:check` for the live add, search and delete check. It spends two credits and uses a throwaway UUID. The regular test suite uses a local stand-in and spends no credits.

## Present a demo

Choose **Run a demo rule** to check a prepared rule locally. Use **Apply fix & recheck** to verify the repair and **Inspect proof** to see assumptions and download the Lean file.

* **Five-pixel escape** is the quickest way to show why the proof matters. All 62 presets pass. Lean classifies widths 913–917 px as failing, which accounts for 848,905 modeled combinations. Chrome then replays 915 px separately. Compare 912, 915 and 918 px before and after the fix.
* **Covered action** shows two disjoint failure bands. The model has 38,710,068 failing combinations and 559,088,833 passing combinations. The browser independently catches 19 failures among the 62 presets.
* **Clipped button label** combines widths 961–1023 px and text scales 122–200%. Compare 121% and 122% at 1000 px. The label box grows with the root size while its slot has a pixel cap. This rule compares boxes, without modeling individual glyphs.
* **Colliding navigation**, **Cramped equation** and **Off-center logo** demonstrate horizontal ordering, padding and center alignment. The other four demos cover diagram containment, tap height, paragraph clipping and link visibility.

The UI derives counts from Lean’s verified intervals using inclusive integer bounds on all three axes. For example, five widths × 1,681 heights × 101 text scales gives 848,905. Only a classification of the full domain or a universal pass qualifies for totals. A sample certificate alone cannot establish those numbers.

## What the proof covers

* Chrome measures 62 combinations of width, height and root font scale plus a custom setting if selected. The count shown beside browser samples describes only those renders.
* For the ten canonical challenge rules the checker generates a separate full-range theorem over integer widths 320–3840, heights 480–2160 and root scale percentages 100–200. The interval boundaries come from CSS. The additional normal-flow models in [ranges.mjs](ranges.mjs) rely on explicit assumptions about the containing track, text wrapping, box sizing or display. These are visible in the proof inspector.
* Other combinations of comparisons, offsets, conditions, visibility and containment can receive a measurement certificate. Lean checks the supplied arithmetic at 1/64 px resolution. A failed sample refutes a universal rule. A sample-only pass leaves unsampled sizes open.
* For “any other object”, the browser compares independent visible boxes at the top of the document. The positioning parent, descendants and empty containers are excluded. Controls and figures are grouped. The browser selects the peer with the smallest separation for each setting. Lean checks those selected pairs. For Verify or the footer it also checks the responsive Verify/footer model. A footer repair can still leave intersections with unrelated content.

## Follow one Tailwind utility

1. [demo.tailwind.css](demo.tailwind.css) applies `bottom-10` to the action below 420 px. The real Tailwind compiler emits `bottom: 2.5rem` into [public/demo.layout.css](public/demo.layout.css). Rebuild after changing the utilities.
2. Both the project page and checker use that compiled stylesheet. Within the phone interval, if H is viewport height and Z is root-font percentage, the action bottom is `H − 40 × Z / 100` CSS pixels. The Lean generator multiplies all edge coordinates by 100 and writes `100 * s.H - (40 * s.Z)`. At H = 844 and Z = 100, that is 804 px. The footer top is 780 px.
3. The checker generates one box formula per responsive interval and runs Lean on the non-overlap proposition. The repair button activates a prepared Tailwind override in the rendered page and checks the corresponding CSS variant again. Lean verifies the geometry or verifies a counterexample. It does not generate UI code.

## From a sentence to a theorem

Pressing **Check rule** parses a supported sentence into a typed non-overlap constraint. The browser resolves the named action from visible links and buttons and resolves the footer from its HTML landmark. A missing or ambiguous match stops the run. The project demo uses ordinary HTML and CSS selectors throughout. Existing checkout markers remain supported.

For an absolutely positioned action, the checker follows its actual positioning parent and binds that parent's stylesheet selector too. Lean computes the fixed parent's viewport rectangle first, then computes the child’s right and bottom edges from that rectangle. Browser validation measures the parent as well as both targets at each sampled setting. Unsupported positioning chains and detected ancestor transforms or clipping give an inconclusive check. This version supports one fixed positioning parent for the action; flex and grid layout are outside this model.

For the Verify/footer rule the Node runner reads the current compiled CSS, emits Lean definitions and the typed rule, then passes the resulting file to Lean. The proof panel exposes the resolved elements, parent, theorem, full file and kernel axiom report. For a failed rule, the theorem establishes a valid screen and a violation on that screen. For a pass, it quantifies over every allowed screen.

The model covers integer widths 320–3840, heights 480–2160 and root-font percentages 100–200. Supported geometry includes fixed viewport rectangles and an absolute action with an explicit width inside a borderless fixed parent, whole px, rem in sixteenths, sums, and inclusive min/max width queries in px. Browser validation compares the edges and the overlap predicate at sample settings including both sides of each breakpoint. The proof assumes the compiled positioning declarations determine the two rectangles.

## Use an owned website

The original checkout integration example lives in [public/checkout.html](public/checkout.html). Open [the checkout](http://127.0.0.1:4178/checkout.html) on its own or use the replay in the checker. The browser loads [checkout.layout.css](public/checkout.layout.css). On each check the runner reads that same file and translates the selected variant to integer rectangle formulas.

For an owned React component, import the layout stylesheet alongside your presentation styles and use visible control names and an unambiguous landmark. The older checkout also supports explicit markers as shown here.

```jsx
import './checkout.layout.css'

export function CheckoutActions() {
  return (
    <>
      <button data-law="buy">Buy ticket</button>
      <aside data-law="banner">Bring a teammate</aside>
    </>
  )
}
```

Use the included layout stylesheet as the supported format. It defines two fixed-position border boxes with explicit left, right, bottom and height values. The supported lengths are nonnegative whole px, rem in sixteenths, and sums of these in calc(). The optional ancestor class `fixed` selects the Buy button's alternative bottom offset. Presentation CSS can supply colors, fonts and other decoration. The theorem assumes a viewport containing block, zero margins and a 16 px base root size scaled by Z. Additional CSS overrides, ancestor transforms and script-driven positioning are outside this model.

From the LayoutLaw repo, check the stylesheet that the owned site actually imports. The CLI writes the complete theorem and proof to stdout and the verdict to stderr.

```sh
node layoutlaw/check-site.mjs /path/to/your/site/checkout.layout.css --fixed > Result.lean
lean Result.lean
```

Exit codes are 0 for proved, 1 for a checked counterexample, and 2 for inconclusive. The CLI checks the source model. The default hunt targets the project demo. The separate owned-site integration uses the earlier two-element checker and grammar. To measure the actual component in an owned Vite app, start the runner with both the app route and the absolute path of the imported positioning stylesheet.

```sh
LAYOUTLAW_PAGE=/checkout LAYOUTLAW_STYLESHEET=/path/to/site/checkout.layout.css node layoutlaw/server.mjs
```

Add this entry to the owned app’s development server proxy and open `/__layoutlaw/` on the **app’s own origin**. The trailing slash resolves the panel assets under the proxy path. The preview loads the real `/checkout` route at that origin, so the checker can measure its rendered DOM. The route must allow same-origin framing. Use the same rule and proof workflow as the included demo.

```js
// vite.config.js — inside server.proxy
'/__layoutlaw': {
  target: 'http://127.0.0.1:4178',
  changeOrigin: false,
  rewrite: path => path.replace(/^\/__layoutlaw/, ''),
}
```

Pre-event feasibility prototype, created 11 December 2026.

## Deploy to Vercel

Use the `layoutlaw` directory as the project root and the Other preset. Set production variables `SITE_URL` (the HTTPS origin without a trailing slash), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and a secret `SESSION_SECRET` (32 random bytes encoded as 64 hex digits). Keep this key stable across deployments. Rotating it signs out existing sessions. Add the exact `/auth/callback` URL to the [Supabase redirect allowlist](../supabase/README.md) and enable GitHub in Supabase Auth.

From this directory, link the project with `vercel link --project layoutlaw`. Run `npm run proofs` with Lean installed after changing the models or demo inputs and commit the regenerated `proofs.json`. Check with `npm run build:hosted` and `npm test`, then deploy from here with `vercel deploy --prod`. The hosted build checks the proof input fingerprint. The hosted checker compares browser measurements with published Lean intervals only for matching rules. Other custom rules show sampled results and an inspector for the measured values. Live Lean compilation requires the local server.

## Hosted rule creation

Apply the Supabase migrations before enabling AI. In Vercel, store `OPENAI_API_KEY` and optionally `COERE_API_KEY` as production secrets. Use a dedicated OpenAI project limited to `gpt-4.1-mini` and a restricted key with Responses write access. Set hard monthly limits on both the project and the key. The initial deployment uses $10 at both levels, which cover the same spend. Rotate the key before its 30-day expiry, replace its Vercel secret and redeploy. See [OpenAI spend controls](https://developers.openai.com/api/docs/guides/spend-limits) for enforcement timing.

With GitHub sign-in, try “Keep 8 px between the heading and description.” Use one requirement on the demo page with at most one explicit pixel value. The server checks the account, input and quota before inference. The model can select a predefined operation and up to two elements. The server builds the formula and description. No generated code runs. Rerunning saved rules, applying fixes and using prepared examples bypass the AI service.

Limits are five translation attempts per minute and 30 per 24 hours per account, with 1,000 across all accounts over a rolling 30 days. These count requests independently of token prices or Coere credits. The database reserves a slot before provider calls, even if a call later fails. Verify quota enforcement with `./scripts/supabase db query --remote --file supabase/tests/translation_limits.sql --yes` from the repository root. The test rolls back its changes.
