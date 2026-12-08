import type { SupportedChainId } from './chains';

const defaultIsLocalDevChainAvailable = (): boolean => import.meta.env.DEV;

/** Debug/dev builds only. Release never lists, persists, or queries Anvil. */
export let isLocalDevChainAvailable = defaultIsLocalDevChainAvailable;

/** Test-only hook to override the local-chain visibility flag. */
export function setLocalDevChainAvailableForTest(value: boolean): void {
  isLocalDevChainAvailable = () => value;
}

export function restoreLocalDevChainAvailableForTest(): void {
  isLocalDevChainAvailable = defaultIsLocalDevChainAvailable;
}

export function productWalletChainIds(all: readonly SupportedChainId[]): SupportedChainId[] {
  return isLocalDevChainAvailable() ? [...all] : all.filter((id) => id !== 'local');
}
