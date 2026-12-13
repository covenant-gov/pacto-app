<script lang="ts">
  import TopicArt from './TopicArt.svelte';

  let {
    slug,
    label = undefined,
  }: {
    slug: string;
    label?: string;
  } = $props();

  const text = $derived(label ?? `#${slug}`);
</script>

<span class="topic-chip">
  <TopicArt variant="chip" {slug} />
  <span class="topic-chip-label">{text}</span>
</span>

<style>
  .topic-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
  }

  .topic-chip-label {
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-secondary);
  }
</style>
