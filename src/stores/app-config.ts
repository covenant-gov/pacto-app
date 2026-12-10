import { writable, get } from 'svelte/store';
import { t } from 'svelte-i18n';
import { z } from 'zod';
import { getAppConfig } from '../lib/api/app-config';
import { showToast } from './toast';

/** Mirrors the Rust `FeatureFlagDescriptor` struct. */
export const FeatureFlagDescriptorSchema = z.object({
  key: z.string().min(1),
  defaultEnabled: z.boolean(),
});

export type FeatureFlagDescriptor = z.infer<typeof FeatureFlagDescriptorSchema>;

/** Mirrors the Rust `AppConfig` struct (`src-tauri/src/app_config.rs`). See `docs/RUNTIME_CONFIG.md`. */
export const AppConfigSchema = z.object({
  squadNameMaxLength: z.number().int().positive(),
  channelNameMaxLength: z.number().int().positive(),
  commonsMaxTags: z.number().int().positive(),
  commonsMaxSquadSlots: z.number().int().positive(),
  deploySafeMaxSigners: z.number().int().positive(),
  roleLabelMaxLength: z.number().int().positive(),
  walletAccountLabelMaxLength: z.number().int().positive(),
  customTokenSymbolMaxLength: z.number().int().positive(),
  pinDigitCount: z.number().int().min(4),
  analyticsEnabled: z.boolean(),
  featureFlags: z.array(FeatureFlagDescriptorSchema),
});

export type AppConfig = z.infer<typeof AppConfigSchema>;

/**
 * Compiled fallback; must match `default_app_config()` in `src-tauri/src/app_config.rs`,
 * except `featureFlags`, which stays empty so experiments are off when the backend is unreachable.
 */
export const DEFAULT_APP_CONFIG: AppConfig = {
  squadNameMaxLength: 50,
  channelNameMaxLength: 35,
  commonsMaxTags: 5,
  commonsMaxSquadSlots: 3,
  deploySafeMaxSigners: 10,
  roleLabelMaxLength: 32,
  walletAccountLabelMaxLength: 64,
  customTokenSymbolMaxLength: 16,
  pinDigitCount: 6,
  analyticsEnabled: false,
  featureFlags: [],
};

/** Runtime application configuration, fetched from the backend at boot. */
export const appConfig = writable<AppConfig>(DEFAULT_APP_CONFIG);

/**
 * Fetch and validate `get_app_config` from the backend, populating `appConfig`.
 * On an unreachable backend or a malformed/missing field, falls back to
 * `DEFAULT_APP_CONFIG` and shows exactly one error toast.
 */
export async function loadAppConfig(): Promise<void> {
  try {
    const raw = await getAppConfig();
    appConfig.set(AppConfigSchema.parse(raw));
  } catch (e) {
    console.error('[app-config] Failed to load/validate app config:', e);
    appConfig.set(DEFAULT_APP_CONFIG);
    showToast(get(t)('errors.appConfigLoadFailed'), undefined, undefined, { error: true });
  }
}
