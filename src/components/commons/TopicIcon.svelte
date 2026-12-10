<script lang="ts">
  import Bitcoin from '@lucide/svelte/icons/bitcoin';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import Bot from '@lucide/svelte/icons/bot';
  import ChartLine from '@lucide/svelte/icons/chart-line';
  import Cpu from '@lucide/svelte/icons/cpu';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Fingerprint from '@lucide/svelte/icons/fingerprint-pattern';
  import Flame from '@lucide/svelte/icons/flame';
  import GraduationCap from '@lucide/svelte/icons/graduation-cap';
  import Hammer from '@lucide/svelte/icons/hammer';
  import Handshake from '@lucide/svelte/icons/handshake';
  import Hash from '@lucide/svelte/icons/hash';
  import KeyRound from '@lucide/svelte/icons/key-round';
  import Landmark from '@lucide/svelte/icons/landmark';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Megaphone from '@lucide/svelte/icons/megaphone';
  import Palette from '@lucide/svelte/icons/palette';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Star from '@lucide/svelte/icons/star';
  import Users from '@lucide/svelte/icons/users';
  import Vote from '@lucide/svelte/icons/vote';
  import { DEFAULT_TOPIC_ICON, type TopicIconName } from '../../lib/topics/topics';

  const ICONS: Record<TopicIconName, typeof Hash> = {
    bot: Bot,
    flame: Flame,
    hammer: Hammer,
    star: Star,
    bitcoin: Bitcoin,
    handshake: Handshake,
    palette: Palette,
    vote: Vote,
    'chart-line': ChartLine,
    landmark: Landmark,
    fingerprint: Fingerprint,
    'book-open': BookOpen,
    'key-round': KeyRound,
    'map-pin': MapPin,
    'eye-off': EyeOff,
    users: Users,
    sparkles: Sparkles,
    cpu: Cpu,
    'graduation-cap': GraduationCap,
    megaphone: Megaphone,
    hash: Hash,
  };

  let {
    name = DEFAULT_TOPIC_ICON,
    size = 16,
  }: {
    name?: TopicIconName;
    size?: number;
  } = $props();

  const Icon = $derived(ICONS[name] ?? Hash);
</script>

<Icon {size} aria-hidden="true" />
