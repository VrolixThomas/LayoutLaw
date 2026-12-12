# LayoutLaw

Describe a responsive layout rule, see where the page breaks, and verify a repair with browser measurements and Lean 4.

[Try the live demo](https://layoutlaw.vercel.app) or [sign in with GitHub](https://layoutlaw.vercel.app/checker?login=start). The first sign-in creates an account. The hosted checker measures the demo in your browser and compares it with Lean proofs generated before deployment. Signed-in users can describe a custom rule in English. The online checker translates it with the OpenAI API and can use Coere memory. Custom rules without a matching proof are checked at sampled sizes.

## Run locally

Use Node.js 22 and Lean 4.19.0. Set `LAYOUTLAW_LEAN` to the Lean executable if it is outside your PATH.

```sh
npm --prefix layoutlaw ci
npm --prefix layoutlaw run build
npm --prefix layoutlaw test
npm --prefix layoutlaw start
```

Open [the checker](http://127.0.0.1:4178/checker) and try the **Five-pixel escape** demo. The prepared checks work without an AI account. Local custom rules use a signed-in Codex CLI. Optional Coere memory uses a server-side key in `layoutlaw/.env`.

Read the [app guide](layoutlaw/README.md) for model assumptions, saved regression tests and the CLI for checking your own stylesheet. A proof covers the stated model. Browser measurements check specific rendered sizes.

See the [Supabase setup and migrations guide](supabase/README.md) to link the checkout and enable hosted accounts.
