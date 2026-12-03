<script lang="ts">
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import GovCtaButton from './GovCtaButton.svelte';
  import GovGateBanner from './GovGateBanner.svelte';
  import GovBootstrapCrewModal from './GovBootstrapCrewModal.svelte';
  import GovCaptainRosterModal from './GovCaptainRosterModal.svelte';
  import GovCaptainResignModal from './GovCaptainResignModal.svelte';
  import { mutinyCaptainResign, type MutinyStatusDto, type QuartermasterStatusDto } from '../../../lib/governance/api';
  import {
    CAPTAIN_ON_SAFE_BANNER_KEY,
    isCaptainOnSafeReason,
    isHatRequiredReason,
    LINK_EVM_BANNER_KEY,
    MUTINY_ACTIVE_BANNER_KEY,
    OFFBOARD_ACTIVE_BANNER_KEY,
    type GovernancePrivilege,
  } from '../../../lib/governance/governance-privilege';
  import { buildGovCommandGates } from '../../../lib/governance/gov-command-gates';
  import { runGovWriteInBackground } from '../../../lib/governance/gov-write-background';
  import { pickRandomRosterCaptain, labeledWearerOptions } from '../../../lib/governance/war-game-captain';
  import { govMemberOptions } from '../../../lib/governance/gov-member-options';

  interface Props {
    network: string;
    parentId: string;
    quartermaster: string;
    mutinyModule: string;
    privilege: GovernancePrivilege;
    mutinyStatus?: MutinyStatusDto | null;
    qmStatus?: QuartermasterStatusDto | null;
    memberEvmOptions?: { address: string; label: string }[];
    memberOptionsLoading?: boolean;
    captainWearers?: string[];
    crewWearers?: string[];
    warGameStack?: boolean;
    onRefreshMutiny?: () => void;
    onRefreshQm?: () => void;
    capabilitiesPending?: boolean;
  }

  let {
    network,
    parentId,
    quartermaster,
    mutinyModule,
    privilege,
    mutinyStatus = null,
    qmStatus = null,
    memberEvmOptions = [],
    memberOptionsLoading = false,
    captainWearers = [],
    crewWearers = [],
    warGameStack = false,
    onRefreshMutiny = () => {},
    onRefreshQm = () => {},
    capabilitiesPending = false,
  }: Props = $props();

  const tFn = get(t);

  let showAddCrew = $state(false);
  let showRemoveCrew = $state(false);
  let showBootstrapModal = $state(false);
  let showResign = $state(false);

  let gates = $derived(
    buildGovCommandGates({
      privilege,
      capabilitiesPending,
      mutinyStatus,
      qmStatus,
      captainWearers,
      crewWearers,
      memberEvmOptions,
    }),
  );
  let captainGate = $derived(gates.captain);
  let qmGate = $derived(gates.qmRoster);
  let execGate = $derived(gates.exec);
  let mutinyActive = $derived(gates.mutinyActive);
  let offboardActive = $derived(gates.offboardActive);
  let resignGate = $derived(gates.resign);
  let randomizeGate = $derived(gates.randomize);
  let bootstrapAvailable = $derived(gates.bootstrapAvailable);
  let bootstrapGate = $derived(gates.bootstrap);
  let needsLinkEvm = $derived(!privilege.myAddress.trim());
  let randomizeExclude = $derived([privilege.myAddress, ...captainWearers]);
  let randomizePool = $derived(labeledWearerOptions(crewWearers, memberEvmOptions));
  let addCrewOptions = $derived(
    govMemberOptions({ roster: memberEvmOptions, crewWearers, preset: 'squadNotCrew' }),
  );
  let removeCrewOptions = $derived(
    govMemberOptions({ roster: memberEvmOptions, crewWearers, preset: 'crewWearers' }),
  );

  function randomizeCaptain() {
    const picked = pickRandomRosterCaptain(randomizePool, randomizeExclude);
    if (!picked) return;
    showResign = false;
    runGovWriteInBackground({
      label: tFn('governance.action.randomizeCaptain'),
      parentId,
      actionKey: 'randomize-captain',
      network,
      job: () =>
        mutinyCaptainResign({
          network,
          parentId,
          mutinyModule,
          newCaptain: picked,
          seatFormerCaptain: true,
        }),
      onSettled: () => onRefreshMutiny(),
    });
  }
</script>

<div class="captain-actions">
  {#if needsLinkEvm}
    <GovGateBanner reason={LINK_EVM_BANNER_KEY} />
  {/if}
  {#if !captainGate.enabled && isCaptainOnSafeReason(captainGate.reason)}
    <GovGateBanner reason={CAPTAIN_ON_SAFE_BANNER_KEY} />
  {:else if !captainGate.enabled && isHatRequiredReason(captainGate.reason)}
    <GovGateBanner reason={captainGate.reason} />
  {/if}
  {#if mutinyActive}
    <GovGateBanner reason={MUTINY_ACTIVE_BANNER_KEY} />
  {/if}
  {#if offboardActive && !mutinyActive}
    <GovGateBanner reason={OFFBOARD_ACTIVE_BANNER_KEY} />
  {/if}
  <div class="row">
    {#if quartermaster}
      <GovCtaButton
        label={tFn('governance.shell.addCrew')}
        variant="primary"
        gate={qmGate}
        onClick={() => (showAddCrew = true)}
      />
      <GovCtaButton
        label={tFn('governance.shell.removeCrew')}
        variant="primary"
        gate={qmGate}
        onClick={() => (showRemoveCrew = true)}
      />
      {#if bootstrapAvailable}
        <GovCtaButton
          label={tFn('governance.action.bootstrapCrew')}
          variant="primary"
          gate={bootstrapGate}
          onClick={() => (showBootstrapModal = true)}
        />
      {/if}
    {/if}
    {#if mutinyModule}
      <GovCtaButton
        label={tFn('governance.action.resignCaptain')}
        variant="primary"
        gate={resignGate}
        onClick={() => (showResign = true)}
      />
    {/if}
  </div>
</div>

<GovCaptainRosterModal
  open={showAddCrew}
  onClose={() => (showAddCrew = false)}
  mode="add"
  {network}
  {parentId}
  {quartermaster}
  {qmStatus}
  memberEvmOptions={addCrewOptions}
  {memberOptionsLoading}
  emptyKey="governance.gate.noSquadMemberToAdd"
  {qmGate}
  {execGate}
  onSubmitted={onRefreshQm}
/>

<GovCaptainRosterModal
  open={showRemoveCrew}
  onClose={() => (showRemoveCrew = false)}
  mode="remove"
  {network}
  {parentId}
  {quartermaster}
  {qmStatus}
  memberEvmOptions={removeCrewOptions}
  {memberOptionsLoading}
  emptyKey="governance.gate.noCrewHatToRemove"
  {qmGate}
  {execGate}
  onSubmitted={onRefreshQm}
/>

<GovBootstrapCrewModal
  open={showBootstrapModal}
  onClose={() => (showBootstrapModal = false)}
  {network}
  {parentId}
  {quartermaster}
  {privilege}
  memberOptions={memberEvmOptions}
  captainAddresses={captainWearers}
  onSubmitted={onRefreshQm}
/>

<GovCaptainResignModal
  open={showResign}
  onClose={() => (showResign = false)}
  {network}
  {parentId}
  {mutinyModule}
  {resignGate}
  {randomizeGate}
  {warGameStack}
  captainGateEnabled={captainGate.enabled}
  {mutinyActive}
  onRandomize={randomizeCaptain}
  onSubmitted={onRefreshMutiny}
/>

<style>
  .captain-actions {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
