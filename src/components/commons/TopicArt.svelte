<script lang="ts">
  import { ditherMaskStyle } from '../../lib/dither';
  import { topicVisual, topicVisualStyle } from '../../lib/commons/topic-visual';
  import TopicIcon from './TopicIcon.svelte';

  let {
    slug,
    variant = 'tile',
    title = '',
  }: {
    slug: string;
    variant?: 'tile' | 'cover' | 'avatar' | 'chip';
    title?: string;
  } = $props();

  const visual = $derived(topicVisual(slug));
  const vars = $derived(topicVisualStyle(visual, { chip: variant === 'chip' }));
  const dither = $derived(ditherMaskStyle(visual.pattern));
  const showIcon = $derived(variant !== 'avatar');
  const showFade = $derived(variant === 'tile' || variant === 'cover');
  const showTitle = $derived(variant === 'tile' && title.length > 0);
  const iconSize = $derived(variant === 'chip' ? 11 : variant === 'cover' ? 28 : 22);
</script>

<div
  class="topic-art topic-art-{variant}"
  style={vars}
  aria-hidden="true"
>
  <span class="topic-art-dither" style={dither}></span>
  {#if showFade}
    <span class="topic-art-fade"></span>
  {/if}
  {#if variant === 'tile' || variant === 'cover'}
    <span class="topic-art-frame"></span>
    <span class="topic-art-content">
      <span class="topic-art-badge">
        <TopicIcon name={visual.icon} size={iconSize} />
      </span>
      {#if showTitle}
        <span class="topic-art-title">{title}</span>
      {/if}
    </span>
  {:else if showIcon}
    <span class="topic-art-icon">
      <TopicIcon name={visual.icon} size={iconSize} />
    </span>
  {/if}
</div>

<style>
  .topic-art {
    position: relative;
    overflow: hidden;
    background-color: color-mix(in oklch, var(--tint) 7%, var(--bg-panel));
    color: color-mix(in oklch, var(--tint) 78%, var(--text-primary));
  }

  .topic-art-dither {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: color-mix(
      in oklch,
      color-mix(in oklch, var(--tint) 62%, var(--bg-panel)) calc(var(--dither-mix) * 1.7%),
      transparent
    );
  }

  .topic-art-fade {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      var(--topic-fade),
      transparent 25%,
      color-mix(in oklch, var(--bg-panel) 82%, transparent) 100%
    );
  }

  .topic-art-frame {
    position: absolute;
    inset: 1px;
    pointer-events: none;
    box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--brand) 40%, transparent);
  }

  .topic-art-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    height: 100%;
    padding: 12px;
    box-sizing: border-box;
  }

  .topic-art-badge {
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    background: var(--bg-elevated);
    border: 1px solid color-mix(in oklch, var(--tint) 55%, var(--border));
    color: color-mix(in oklch, var(--tint) 78%, var(--text-primary));
  }

  .topic-art-title {
    max-width: 100%;
    padding: 4px 10px;
    font-family: var(--font-ui);
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    line-height: 1.2;
    text-transform: uppercase;
    text-align: center;
    color: var(--text-primary);
    background: color-mix(in oklch, var(--bg-page) 80%, transparent);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .topic-art-tile,
  .topic-art-cover {
    width: 100%;
    height: 100%;
    aspect-ratio: 16 / 10;
    border: 1px solid var(--border-subtle);
  }

  .topic-art-cover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    aspect-ratio: auto;
    border: none;
  }

  .topic-art-cover .topic-art-badge {
    width: 48px;
    height: 48px;
  }

  .topic-art-avatar {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: none;
  }

  .topic-art-icon {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
  }

  .topic-art-chip {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    border-radius: 50%;
    border: 1px solid var(--border-subtle);
    display: grid;
    place-items: center;
  }
</style>
