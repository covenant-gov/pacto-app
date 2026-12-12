<script lang="ts">
  import * as Tooltip from '$lib/components/ui/tooltip';
  import DmWalletHome from './DmWalletHome.svelte';

  let {
    shareDisabled = false,
    shareBusy = false,
  }: {
    shareDisabled?: boolean;
    shareBusy?: boolean;
  } = $props();
</script>

<Tooltip.Provider>
  <DmWalletHome
    npub="npub1peer"
    accounts={[]}
    selectedAccountId=""
    onSelectAccount={() => {}}
    onRefresh={() => {}}
    onSend={() => {}}
    onRequest={() => {}}
    onShare={() => {}}
    {shareDisabled}
    {shareBusy}
    peerName="Ada"
    activity={[]}
    onShowAll={() => {}}
  />
</Tooltip.Provider>
