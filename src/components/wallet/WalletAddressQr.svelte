<script lang="ts">
  import { encode } from 'uqr';

  let { value, ariaLabel }: { value: string; ariaLabel: string } = $props();

  const qr = $derived(encode(value));
</script>

<svg class="wallet-qr" viewBox="0 0 {qr.size} {qr.size}" role="img" aria-label={ariaLabel}>
  <rect width={qr.size} height={qr.size} class="wallet-qr-bg" />
  {#each qr.data as row, y (y)}
    {#each row as on, x (`${x}-${y}`)}
      {#if on}
        <rect {x} {y} width="1" height="1" class="wallet-qr-mod" />
      {/if}
    {/each}
  {/each}
</svg>

<style>
  .wallet-qr {
    display: block;
    width: min(220px, 70vw);
    height: auto;
    background: var(--bg-elevated);
  }

  .wallet-qr-bg {
    fill: var(--bg-elevated);
  }

  .wallet-qr-mod {
    fill: var(--text-primary);
  }
</style>
