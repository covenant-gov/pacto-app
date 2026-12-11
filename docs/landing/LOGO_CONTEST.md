# Logo contest (retired)

## Public state

The community logo contest campaign is **ended**. The standalone rules/brief route is retired:

- **Old URL:** <https://covenant-gov.github.io/pacto-app/logo-contest/> redirects to the [blog index](https://covenant-gov.github.io/pacto-app/blog/) via `redirects` in [`landing/astro.config.mjs`](../../landing/astro.config.mjs).
- **Archive post:** [Help shape Pacto’s next identity: introducing the logo contest](https://covenant-gov.github.io/pacto-app/blog/introducing-the-logo-contest/) remains on the blog with updated “contest ended” copy and no links to the removed contest page.
- **Promos removed:** header/footer nav, homepage contest banner, and download-section contest callout are gone.

Copy for the archive post lives in `landing/src/content/blog.ts` (`logoContestPost`). Campaign social preview image: `landing/public/assets/logo-contest-og.png`. The current website and app logo stay unchanged until selection, rights agreement, and final assets are complete.

## Local verification

From the repository root:

```sh
pnpm --filter pacto-landing build
pnpm --filter pacto-landing preview --host 127.0.0.1 --port 4321
```

Spot-check `/pacto-app/`, `/pacto-app/logo-contest/` (redirect to blog), `/pacto-app/blog/`, and `/pacto-app/blog/introducing-the-logo-contest/`.

Landing changes deploy with the `deploy-landing` workflow or the next release; see [operator updates](../build/OPERATOR_UPDATES.md#emergency-republish).