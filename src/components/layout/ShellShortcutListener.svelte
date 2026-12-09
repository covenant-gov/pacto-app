<script lang="ts">
  import { lockAppSession } from '../../lib/app/lock-app-session';
  import { requestCommandPalette } from '../../lib/shell/command-palette';
  import { selectTopNavSpace } from '../../lib/shell/select-top-nav-space';
  import { matchShellShortcut } from '../../lib/shell/shell-shortcuts';

  $effect(() => {
    function onKey(event: KeyboardEvent) {
      const action = matchShellShortcut(event);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action.type === 'space') selectTopNavSpace(action.tab);
      else if (action.type === 'command-palette') requestCommandPalette();
      else void lockAppSession();
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
</script>
