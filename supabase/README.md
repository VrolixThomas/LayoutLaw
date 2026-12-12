# LayoutLaw on Supabase

Run these commands from the repository root with Node 22. The wrapper pins Supabase CLI 3.6.0. No global installation is required.

```sh
./scripts/supabase login --no-browser
./scripts/setup-supabase
./scripts/setup-supabase --apply
```

Open the CLI link in your existing browser and finish verification in the terminal. Use an account with access to the project. The setup script defaults to the LayoutLaw project. For a separate instance, export `SUPABASE_PROJECT_REF` before running both setup commands. In automation supply a restricted `SUPABASE_ACCESS_TOKEN` through the secret store.

The first setup run links the checkout, validates config, previews pending migrations and compares remote settings. Review those changes. The apply run pushes pending migrations and declared auth settings and writes the project URL and publishable key into the ignored `layoutlaw/.env`. It preserves the Coere key. Restart LayoutLaw to load the settings. Keep all personal tokens, database credentials and service keys out of Git and out of the web app.

## Change the schema

```sh
./scripts/supabase migration new describe_the_change
# Edit the new SQL file under supabase/migrations.
./scripts/supabase db push --remote --skip-vault --dry-run
./scripts/supabase db push --remote --skip-vault --yes
./scripts/supabase migration list --remote
```

Use a new migration for each change. The CLI targets the local database by default. The explicit remote flag selects the linked database. The database migration history records applied files.

## Check isolation

```sh
./scripts/supabase db query --remote --file supabase/tests/ownership.sql --yes
```

The check inserts two synthetic users in a transaction, impersonates the authenticated role, verifies rule and memory isolation, checks anonymous grants and rolls back. Run this against a test project if you add external side effects to the user creation process.

## Auth configuration

The config file declares the production site URL, the exact production callback and two local callbacks on port 4178. Review changes with `./scripts/supabase config diff` and apply with `./scripts/supabase config push --yes`. Keep any hosted production URLs in the allowlist when deploying. The setup script leaves undeclared settings untouched.

Signing in to GitHub for the Supabase repository connection is separate from offering GitHub as a sign-in provider to LayoutLaw users. The latter requires a GitHub OAuth app with a callback of `https://<project-ref>.supabase.co/auth/v1/callback`. Keep the OAuth client secret in Supabase Auth or the deployment secret store.

After creating the OAuth app, run `./scripts/setup-github-auth`. It prompts for the client ID and reads the secret without echoing it. For automated setup supply `SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET` from the deployment secret store. This step only enables the GitHub provider on the selected project. The Vercel app uses GitHub only. The local app also supports email links, subject to Supabase SMTP configuration.

## Standards and agent grants

The standards migration adds account settings, opt-in failure counts and one expiring agent grant to the memory profile. The authenticated RPC binds all writes to the caller’s profile. The public agent lookup returns a restricted projection only when given a valid grant digest. Profile deletion removes the grant. Run the transaction test after migrations.

```sh
./scripts/supabase db query --remote --file supabase/tests/standards.sql --yes
```
