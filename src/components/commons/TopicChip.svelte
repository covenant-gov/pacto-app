<script lang="ts">
  let { slug }: { slug: string } = $props();
</script>

<span class="topic-chip">
  <span class="topic-chip-hash" aria-hidden="true">#</span>
  <span class="topic-chip-label">{slug}</span>
</span>

<style>
  .topic-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 24px;
  }

  .topic-chip-hash {
    font-family: var(--font-mono-family);
    font-weight: 500;
    font-size: 0.8125rem;
    color: var(--brand-hover);
  }

  .topic-chip-label {
    font-family: var(--font-ui);
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-secondary);
  }
</style>
