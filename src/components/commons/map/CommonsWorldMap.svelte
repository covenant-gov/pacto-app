<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import {
    countriesFeatureCollection,
    countryFeatureForCode,
    landFeatureCollection,
  } from '../../../lib/commons/map/basemap';
  import {
    countVisualWeight,
    createRegionProjection,
    createWorldProjection,
    projectPoint,
    projectedRadiusPx,
    renderFeaturePath,
    softCircleFeature,
  } from '../../../lib/commons/map/projection';
  import type { RegionCountRow } from '../../../lib/commons/map/region-counts';
  import { ancestry, displayName, resolveRegion } from '../../../lib/commons/regions';

  interface Props {
    focusCode: string | null;
    circles: RegionCountRow[];
    onSelect: (code: string) => void;
  }

  let { focusCode, circles, onSelect }: Props = $props();

  let hostEl: HTMLDivElement | undefined = $state();
  let width = $state(720);
  let height = $state(380);

  $effect(() => {
    if (!hostEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      width = Math.max(320, Math.floor(entry.contentRect.width));
      height = Math.max(240, Math.floor(entry.contentRect.height));
    });
    ro.observe(hostEl);
    return () => ro.disconnect();
  });

  const focusRegion = $derived(focusCode ? resolveRegion(focusCode) : undefined);
  const countryAncestor = $derived.by(() => {
    if (!focusCode) return undefined;
    return ancestry(focusCode).find((r) => r.level === 'country');
  });
  const highlightCountry = $derived(
    countryAncestor ? countryFeatureForCode(countryAncestor.code) : undefined
  );

  const projection = $derived.by(() => {
    const size = { width, height };
    if (focusRegion) {
      return createRegionProjection(size, focusRegion.center, focusRegion.radiusKm);
    }
    return createWorldProjection(size);
  });

  const landPath = $derived(
    landFeatureCollection.features.map((f) => renderFeaturePath(projection, f)).join('')
  );
  const countryPaths = $derived(
    countriesFeatureCollection.features.map((f) => ({
      id: String(f.id ?? ''),
      d: renderFeaturePath(projection, f),
    }))
  );
  const softPath = $derived.by(() => {
    if (!focusRegion) return '';
    return renderFeaturePath(projection, softCircleFeature(focusRegion.center, focusRegion.radiusKm));
  });
  const highlightPath = $derived(
    highlightCountry ? renderFeaturePath(projection, highlightCountry) : ''
  );

  const markers = $derived.by(() => {
    const loc = $locale ?? 'en';
    // Soft circle already marks the focused region; markers are for drill-down children / world.
    return circles
      .filter((row) => row.region.code !== focusCode)
      .map((row) => {
        const center = projectPoint(projection, row.region.center);
        if (!center) return null;
        const weight = countVisualWeight(row.count);
        const r = Math.max(
          10,
          Math.min(64, projectedRadiusPx(projection, row.region.center, row.region.radiusKm))
        );
        return {
          code: row.region.code,
          label: displayName(row.region.code, loc),
          count: row.count,
          x: center[0],
          y: center[1],
          r,
          weight,
        };
      })
      .filter((m): m is NonNullable<typeof m> => m != null);
  });

  function onKeyActivate(event: KeyboardEvent, code: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(code);
    }
  }
</script>

<div class="map-host" bind:this={hostEl}>
  <svg
    class="map-svg"
    viewBox={`0 0 ${width} ${height}`}
    role="img"
    aria-label={$t('commons.map.svgAria')}
  >
    <title>{$t('commons.map.svgTitle')}</title>
    <rect class="map-ocean" x="0" y="0" width={width} height={height} />
    <path class="map-land" d={landPath} />
    {#each countryPaths as c (c.id)}
      {#if c.d}
        <path class="map-country" d={c.d} />
      {/if}
    {/each}
    {#if highlightPath}
      <path class="map-country-focus" d={highlightPath} />
    {/if}
    {#if softPath}
      <path class="map-soft" d={softPath} />
    {/if}
    {#each markers as m (m.code)}
      <g class="map-marker" transform={`translate(${m.x} ${m.y})`}>
        <circle
          class="map-circle"
          r={m.r}
          style={`--w: ${m.weight}`}
          role="button"
          tabindex="0"
          aria-label={$t('commons.map.circleAria', {
            values: { region: m.label, count: m.count },
          })}
          onclick={() => onSelect(m.code)}
          onkeydown={(e) => onKeyActivate(e, m.code)}
        />
        <foreignObject
          class="map-pill-fo"
          x={-56}
          y={-m.r - 28}
          width="112"
          height="24"
        >
          <div class="map-pill" xmlns="http://www.w3.org/1999/xhtml">
            <span class="map-pill-label">{m.label}</span>
            <span class="map-pill-count">{m.count}</span>
          </div>
        </foreignObject>
      </g>
    {/each}
  </svg>
</div>

<style>
  .map-host {
    position: relative;
    width: 100%;
    min-height: 280px;
    height: 100%;
    border-radius: 12px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    overflow: hidden;
  }

  .map-svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .map-ocean {
    fill: var(--art-paper, var(--bg-base));
  }

  .map-land {
    fill: var(--art-ink, var(--text-muted));
    fill-opacity: 0.12;
    stroke: none;
    pointer-events: none;
  }

  .map-country {
    fill: none;
    stroke: var(--border-subtle);
    stroke-width: 0.6;
    pointer-events: none;
  }

  .map-country-focus {
    fill: var(--brand-soft);
    fill-opacity: 0.35;
    stroke: var(--brand-line, var(--brand));
    stroke-width: 1.2;
    pointer-events: none;
  }

  .map-soft {
    fill: var(--brand-soft);
    fill-opacity: 0.28;
    stroke: var(--brand);
    stroke-width: 1.5;
    stroke-opacity: 0.55;
    pointer-events: none;
  }

  .map-circle {
    fill: var(--brand-soft);
    fill-opacity: calc(0.25 + (var(--w) * 0.45));
    stroke: var(--brand);
    stroke-width: 1.5;
    stroke-opacity: calc(0.45 + (var(--w) * 0.45));
    cursor: pointer;
    outline: none;
    transition:
      fill-opacity 200ms var(--ease-out, ease),
      stroke-opacity 200ms var(--ease-out, ease);
  }

  .map-circle:hover,
  .map-circle:focus-visible {
    fill-opacity: calc(0.4 + (var(--w) * 0.4));
    stroke-width: 2.25;
  }

  .map-circle:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .map-circle {
      transition: none;
    }
  }

  .map-pill-fo {
    pointer-events: none;
    overflow: visible;
  }

  .map-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    max-width: 112px;
    margin: 0 auto;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel, var(--bg-elevated));
    color: var(--text-primary);
    font-size: 0.6875rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .map-pill-count {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
