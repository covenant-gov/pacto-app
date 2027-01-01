# Logo contest (retired)

The community logo contest campaign is **ended**. Public contest URLs redirect to the locale home page via `redirects` in [`landing/astro.config.mjs`](../../landing/astro.config.mjs):

- <https://covenant-gov.github.io/pacto-app/logo-contest/>
- <https://covenant-gov.github.io/pacto-app/blog/introducing-the-logo-contest/>

The retired `/how-it-works` and `/blog` routes also redirect to the matching locale home.

Header/footer nav, homepage banner, download callout, and the contest page are gone.

## Local verification

From the repository root:

```sh
pnpm --filter pacto-landing build
pnpm --filter pacto-landing preview --host 127.0.0.1 --port 4321
```

Spot-check `/pacto-app/`, `/pacto-app/logo-contest/` (redirect to home), `/pacto-app/how-it-works/`, and `/pacto-app/blog/`.

Landing changes deploy with the `deploy-landing` workflow or the next release; see [operator updates](../build/OPERATOR_UPDATES.md#emergency-republish).
