<script lang="ts">
  import { t } from 'svelte-i18n';
  import type {
    GlobalSponsorFactorySolvency,
    UsernameNftEligibility,
    UsernameNftSponsorNoteKind,
  } from '../../../lib/governance/username-nft-eligibility';
  import { usernameNftSponsorNoteKind } from '../../../lib/governance/username-nft-eligibility';

  let {
    payFrom,
    eligibility,
    solvency = null,
  }: {
    payFrom: 'default' | 'squad';
    eligibility: UsernameNftEligibility;
    solvency?: GlobalSponsorFactorySolvency | null;
  } = $props();

  const kind: UsernameNftSponsorNoteKind = $derived(
    usernameNftSponsorNoteKind({ payFrom, eligibility, solvency }),
  );
</script>

{#if kind === 'ok'}
  <p class="username-nft-sponsor-note" role="note">
    {$t('governance.usernameNftSponsor.note')}
  </p>
{:else if kind === 'underfunded'}
  <p class="username-nft-sponsor-note underfunded" role="alert">
    {$t('governance.usernameNftSponsor.underfunded')}
  </p>
{:else if kind === 'unavailable'}
  <p class="username-nft-sponsor-note underfunded" role="alert">
    {$t('governance.error.sponsorPathUnavailable')}
  </p>
{/if}

<style>
  .username-nft-sponsor-note {
    margin: 8px 0 0;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--brand) 28%, transparent);
    background: color-mix(in srgb, var(--brand) 8%, transparent);
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .username-nft-sponsor-note.underfunded {
    border-color: color-mix(in srgb, var(--warning) 40%, transparent);
    background: color-mix(in srgb, var(--warning) 12%, transparent);
  }
</style>
