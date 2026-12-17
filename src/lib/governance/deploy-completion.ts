import type { CombinedGovSponsorDeployComplete } from './start-pacto-gov-and-sponsor-deploy';
import { isGlobalSponsorFundsErrorCode } from './gov-write-errors';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';

/** Toast after the combined gov+sponsor wizard; `action` maps to a dashboard navigation target. */
export interface DeployCompletionToast {
  message: string;
  error?: boolean;
  actionLabel?: string;
  action?: 'open-launchpad' | 'open-governance' | 'open-settings';
}

/** Completion toast for the combined wizard: soft-failures first, then gov/sponsor success copy. */
export function govAndSponsorCompletionToast(
  out: CombinedGovSponsorDeployComplete,
): DeployCompletionToast {
  const tr = get(t);
  if (out.finishSponsorNeeded) {
    if (out.sponsorErrorCode === 'BUNDLER_CONFIG') {
      return {
        message: tr('governance.error.bundlerConfig'),
        error: true,
        actionLabel: tr('governance.error.openSettings'),
        action: 'open-settings',
      };
    }
    let message: string;
    if (isGlobalSponsorFundsErrorCode(out.sponsorErrorCode)) {
      message = tr('governance.deployCompletion.sponsorFailedGlobalFunds');
    } else if (out.sponsorError) {
      message = tr('governance.deployCompletion.sponsorFailedWithError', {
        values: { error: out.sponsorError },
      });
    } else {
      message = tr('governance.deployCompletion.sponsorFailed');
    }
    return {
      message,
      error: true,
      actionLabel: tr('governance.deployCompletion.finishSponsor'),
      action: 'open-launchpad',
    };
  }
  if (out.bootstrapError) {
    return {
      message: out.gov
        ? tr('governance.deployCompletion.govBootstrapFailed', { values: { error: out.bootstrapError } })
        : tr('governance.deployCompletion.sponsorBootstrapFailed', { values: { error: out.bootstrapError } }),
      error: true,
      actionLabel: tr('governance.deployCompletion.openGovernance'),
      action: 'open-governance',
    };
  }
  if (out.gov) {
    return {
      message: out.bootstrapped
        ? tr('governance.deployCompletion.govBootstrapped')
        : tr('governance.deployCompletion.govBootstrapLater'),
    };
  }
  return {
    message: out.bootstrapped
      ? tr('governance.deployCompletion.sponsorBootstrapped')
      : tr('governance.deployCompletion.sponsorBootstrapLater'),
  };
}
