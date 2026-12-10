<script lang="ts">
  import TopicArt from '../commons/TopicArt.svelte';

  let {
    src = null,
    name = '',
    seed = '',
    size = 40,
    variant = 'circle',
    fill = false,
  }: {
    src?: string | null;
    name?: string;
    seed?: string;
    size?: number;
    variant?: 'circle' | 'cover';
    fill?: boolean;
  } = $props();

  let broken = $state(false);

  const displaySrc = $derived(src?.trim() && !broken ? src.trim() : null);
  const letter = $derived((name.trim() || '?').charAt(0).toUpperCase());
  const gradientSeed = $derived(seed.trim() || name.trim() || '?');

  $effect(() => {
    void src;
    broken = false;
  });

  const boxStyle = $derived.by(() => {
    if (variant === 'circle' && !fill) {
      return `width:${size}px;height:${size}px`;
    }
    return '';
  });
</script>

<div class="squad-avatar" class:squad-avatar-cover={variant === 'cover'} class:squad-avatar-fill={fill} style={boxStyle}>
  {#if displaySrc}
    <img src={displaySrc} alt="" loading="lazy" decoding="async" onerror={() => (broken = true)} />
  {:else}
    <TopicArt variant="avatar" slug={gradientSeed} />
    <span aria-hidden="true">{letter}</span>
  {/if}
</div>

<style>
  .squad-avatar {
    position: relative;
    flex-shrink: 0;
    overflow: hidden;
    border-radius: 50%;
    background-color: var(--bg-elevated);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .squad-avatar-fill {
    width: 100%;
    height: 100%;
  }

  .squad-avatar-cover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: 0;
  }

  .squad-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .squad-avatar span {
    position: relative;
    z-index: 1;
    font-weight: 700;
    color: var(--text-primary);
    font-size: 1.25rem;
  }

  .squad-avatar-cover span {
    font-size: 2.5rem;
  }
</style>
