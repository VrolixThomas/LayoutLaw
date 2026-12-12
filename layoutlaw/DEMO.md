# LayoutLaw | The bug 62 screens missed

**Two-minute pitch · One speaker · Four tabs**

Read the quoted lines. The italic lines are cues. Keep the last few seconds free for the audience to see the result.

## Ten-second Coere walkthrough

Open [Coere memory · demo profile](https://layoutlaw.vercel.app/checker#memory-demo) in a second tab before the pitch. The example uses a sample preference and failure history. The checks measure the live preview. If you already repaired the footer, it should pass on the phone too.

*Point to 48 px, then the repeated failure. Click **Try phone size**.*

> Coere remembers my 48-pixel tap target. After two footer bugs, LayoutLaw suggests a check. My coding agent can reuse both.

## On stage

### 0:00–0:18 · Would you ship it?

*Tab 1 · [Five-pixel escape](https://layoutlaw.vercel.app/checker?demo=repair-edge). Start at **912 px**. Click **918 px**, pause, then **915 px**.*

> At 912 pixels, this button fits. At 918, it still fits. Would you ship it?
>
> Watch what happens in between. At 915, the button sticks out by 25 pixels.

### 0:18–0:34 · How it slipped through

*Expand **Measurements and proof**. Point to the line about browser presets.*

> We often test a UI by resizing the browser, clicking through it on a few devices, or comparing screenshots in Playwright. We tried 62 screen settings. All 62 passed.

### 0:34–0:57 · What LayoutLaw does

*Collapse the details. Point to **913–917 px**, then click **Apply fix & recheck**. Let **Fix verified** land.*

> With LayoutLaw, we start with a rule. “Keep this button inside its frame.”
>
> LayoutLaw turns supported CSS into math. Lean, a proof checker, verifies exactly where the rule breaks. Just five widths, from 913 to 917.
>
> Now the fix holds across the entire model.

### 0:57–1:12 · Why it matters on a phone

*Tab 2 · [Covered action](https://layoutlaw.vercel.app/checker?demo=layout-repaired). Point to the bottom of the phone. Click **Apply fix & recheck**.*

> Here’s a bug you can feel. On this phone, the footer covers half the Verify button. That’s 24 pixels. Apply the fix. Now there’s an eight-pixel gap.

### 1:12–1:34 · How Coere helps

*Tab 3 · Show the prepared [Coere example](https://layoutlaw.vercel.app/checker#memory). Point first to the request with no number, then to **≥ 48 px** in the interpreted rule.*

> I told LayoutLaw once that my Verify button should be at least 48 pixels tall. This time I asked, “Use my preferred minimum height for the Verify button.”
>
> See the 48? Coere remembered it for my account. AI interprets my request, and LayoutLaw measures the button.

### 1:34–1:55 · From demo to codebase

*Tab 4 · Show the [checkout rule](examples/store/layoutlaw.json) beside the two passing terminal results. Point at `.pay`, `.notice` and `8`.*

> In your repo, point a rule at your CSS and two elements. Here, Pay must stay eight pixels above the checkout notice. Run that check on every pull request. If someone changes eight to seven, the build fails.

### 1:55–2:00 · Close

*Look up.*

> Nobody remembered to test 915 pixels. LayoutLaw found it anyway.

---

## Before the pitch

1. **Prepare the two failures.** Open tabs 1 and 2 in order. If either shows **Fix verified**, choose **Undo repair** on that example. Leave tab 2 at 390 × 844 and 100% text. Return to tab 1 and click **912 px**. Keep the rule and preview visible together. The pass at 912 describes the current width. **Bug found** describes the whole range.
2. **Prepare the memory result.** Sign in to LayoutLaw with GitHub in a demo account. In **Coere memory**, open **Teach Coere a preference** and select “I prefer the Verify button to be at least 48 px tall.” Click **Check rule** and wait for storage. Reopen **Coere memory** and choose **Use my preferred height**. Click **Check rule** again. Leave the second request and the returned value visible. Confirm the message “Coere supplied the pixel value from your preference.” Keep this tab open without refreshing. These are live custom requests.
3. **Prepare the repo.** From the repository root, run `npm --prefix layoutlaw run verify` with dependencies and Lean installed. Open the [manifest](examples/store/layoutlaw.json) beside the output. Both results should say `proved`. Use a large terminal font. Show the result you ran in rehearsal.
4. **If time slips**, skip the phone example. If memory is unavailable, show the two example prompts and say “When Coere can match one saved height to this button, LayoutLaw reuses it. Otherwise I supply the number.” Avoid claiming a recall without the confirmation.

## If the judges want to go deeper

### Can I test my own app?

*Open the [developer guide](https://layoutlaw.vercel.app/guide#repo).*

> Bug Hunter runs on our built-in page. For your own project, copy the example layoutlaw.json, point it at your compiled CSS, and change the selectors. Today the verifier handles supported positioning rules like minimum height, separation and overlap. Run it alongside your browser tests in CI.

For a concrete regression, work on a temporary copy. Run these commands from the repository root with Node 22 and Lean 4.19.0 available.

```sh
demo_dir=$(mktemp -d)
cp layoutlaw/examples/store/layoutlaw.json "$demo_dir/"
sed 's/4rem + 8px/4rem + 7px/' layoutlaw/examples/store/checkout.css > "$demo_dir/checkout.css"
node layoutlaw/verify-rules.mjs "$demo_dir/layoutlaw.json"
```

The first check exits with 1. Point to the counterexample at **375 × 667, 150% text**. Restore the 8 px gap and rerun.

```sh
cp layoutlaw/examples/store/checkout.css "$demo_dir/"
node layoutlaw/verify-rules.mjs "$demo_dir/layoutlaw.json"
```

Both rules now pass. For a real app, see the [CLI setup](https://layoutlaw.vercel.app/guide#repo). The verifier reads the supplied CSS locally. Pasting an arbitrary public URL into Bug Hunter is outside this demo.

### What does Coere remember, and who suggests rules?

> Coere Forge stores preferences for each user. LayoutLaw checks that a recalled value matches the requested measurement and element. If two heights conflict, we ask for an explicit value.
>
> You can also opt into learning. If the same supported check fails twice, LayoutLaw suggests checking it again. Supabase keeps the exact settings and counts. Coere receives a summary of the recurring issue.

*Open [My design standards](https://layoutlaw.vercel.app/checker#standards). Show **Learn from failed checks**. A coding agent can read approved standards and suggestions through a read-only key. Project-specific selectors still need mapping. Keep keys off the projector.*

### Did you actually render 598 million screens?

> We rendered 62 presets and replayed the failure at 915 pixels. Lean checked the math over 597,798,901 combinations of width, height and text scale. That guarantee depends on the CSS model. For a rule we can only sample, we show which screens we tested.

*For the hosted examples, Lean verified the proofs before deployment. The browser measures the page live. Open **Measurements and proof → Inspect proof** to show the assumptions. The five failing widths account for 848,905 modeled combinations.*

### Reference notes

The [event FAQ](https://zerotodemo.com/faq) sets the two-minute pitch limit. The testing example uses Playwright’s [device emulation](https://playwright.dev/docs/emulation) and [screenshot comparisons](https://playwright.dev/docs/test-snapshots). The 62 presets belong to [LayoutLaw’s demo](public/puzzle.mjs). See the [proof data](proofs.json) and [preference recall checks](hosted-rules.test.mjs).
