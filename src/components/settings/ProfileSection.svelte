<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { loadProfile, profiles, profileLoadingStates } from '../../stores/profiles';
  import { currentUser } from '../../stores/auth-session';
  import { publishBoundUsername, updateProfile } from '../../lib/api/nostr';
  import { getProfileAvatarSrc, getProfileBannerSrc } from '../../lib/utils/profile';
  import { openExternalUrl } from '../../lib/utils/open-external';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { showToast } from '../../stores/toast';
  import EditIconButton from '../ui/EditIconButton.svelte';
  import AvatarPicker from '../ui/AvatarPicker.svelte';
  import PactoIdRow from '../profile/PactoIdRow.svelte';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { ensureOwnUsername, mintedUsernameFromState, usernameState } from '../../stores/username';
  import { get } from 'svelte/store';

  let userNpub = $derived($currentUser?.npub || '');
  let profile = $derived(userNpub ? $profiles[userNpub] : null);
  let loading = $derived(userNpub ? ($profileLoadingStates[userNpub] || false) : false);

  // Compute avatar and banner sources with caching priority
  let avatarSrc = $derived(getProfileAvatarSrc(profile));
  let bannerSrc = $derived(getProfileBannerSrc(profile));

  let error: string | null = $state(null);

  // Edit profile state
  let isEditing = $state(false);
  let editName = $state('');
  let editAbout = $state('');
  let editAvatarUrl = $state('');
  let saveError: string | null = $state(null);
  let savingProfile = $state(false);
  const mintedName = $derived(mintedUsernameFromState($usernameState, userNpub));
  const displayName = $derived(profile?.display_name || profile?.name || '');
  const usernamePending = $derived(
    $usernameState.status === 'idle' || $usernameState.status === 'loading',
  );

  // Load profile whenever the logged-in user's npub changes
  $effect(() => {
    if (userNpub) {
      loadUserProfile(userNpub);
      ensureOwnUsername();
    }
  });

  async function loadUserProfile(npub: string) {
    if (!npub) return;

    try {
      error = null;
      await loadProfile(npub);
    } catch (e) {
      error = e instanceof Error ? e.message : $t('profile.failedToLoadProfile');
      console.error('Profile load error:', e);
    }
  }

  onMount(() => {
    // Initial load will be triggered by reactive statement above
    if (!userNpub) {
      error = $t('profile.noUserLoggedIn');
    }
  });

  function startEditing() {
    isEditing = true;
    saveError = null;
    editName = profile?.name || profile?.display_name || '';
    editAbout = profile?.about || '';
    editAvatarUrl = profile?.avatar || '';
  }

  function cancelEditing() {
    isEditing = false;
    saveError = null;
  }

  function handleAvatarChange(url: string) {
    editAvatarUrl = url;
  }

  async function handleSaveProfile() {
    if (savingProfile) return;
    saveError = null;
    savingProfile = true;
    try {
      const boundName = mintedUsernameFromState(get(usernameState), get(currentUser)?.npub);
      const banner = profile?.banner ?? '';
      const receipt = boundName
        ? await publishBoundUsername({
            name: boundName,
            avatar: editAvatarUrl,
            banner,
            about: editAbout.trim(),
          })
        : await updateProfile({
            name: editName.trim(),
            avatar: editAvatarUrl,
            banner,
            about: editAbout.trim(),
          });
      isEditing = false;
      showToast($t('profile.profilePublished', { values: { count: receipt.verifiedCount } }));
    } catch (e: unknown) {
      console.error('Save profile failed:', e);
      const msg = getInvokeErrorMessage(e, $t('profile.couldNotPublishProfile'));
      saveError = msg;
      showToast(msg);
    } finally {
      savingProfile = false;
    }
  }

</script>

<section class="profile-identity" aria-labelledby="profile-identity-heading">
  <header class="profile-head">
    <h1 id="profile-identity-heading">{$t('profile.title')}</h1>
    <div class="profile-head-actions">
      {#if loading}
        <span
          class="profile-restore-spinner"
          role="status"
          aria-label={$t('profile.restoring')}
        ></span>
      {/if}
      {#if isEditing}
        <button type="button" class="btn-cancel-edit" onclick={cancelEditing} disabled={savingProfile}>{$t('profile.cancel')}</button>
        <button type="button" class="btn-save-edit" onclick={handleSaveProfile} disabled={savingProfile}>
          {savingProfile ? $t('profile.publishing') : $t('profile.save')}
        </button>
      {:else}
        <EditIconButton
          ariaLabel={$t('profile.editProfile')}
          title={$t('profile.editProfile')}
          className="profile-edit-btn"
          disabled={usernamePending}
          onclick={startEditing}
        />
      {/if}
    </div>
  </header>

  {#if !userNpub}
    <div class="error-state">
      <p>{error ?? $t('profile.noUserLoggedIn')}</p>
      <p class="error-detail">{$t('profile.errorDetail')}</p>
    </div>
  {:else}
    {#if error}
      <div class="profile-load-error" role="alert">
        <p>{error}</p>
        <p class="error-detail">{$t('profile.errorDetail')}</p>
      </div>
    {/if}
    <div class="identity-card">
      {#if bannerSrc}
        <div class="profile-banner">
          <img
            src={bannerSrc}
            alt=""
            class="banner-img"
            onerror={(e) => {
              const img = e.currentTarget as HTMLImageElement;
              img.style.display = 'none';
              const placeholder = img.nextElementSibling as HTMLElement;
              if (placeholder?.classList.contains('banner-placeholder')) {
                placeholder.style.display = 'block';
              }
            }}
          />
          <div class="banner-placeholder" style="display: none;" aria-hidden="true"></div>
        </div>
      {/if}

      <div class="identity-row">
        <div class="avatar-section">
          <AvatarPicker
            src={isEditing ? (editAvatarUrl || avatarSrc) : avatarSrc}
            editable={isEditing}
            disabled={savingProfile}
            size={96}
            chooseTitle={$t('profile.chooseAvatarImage')}
            editAriaLabel={$t('profile.changeAvatar')}
            cropTitle={$t('profile.crop.title')}
            imageAlt={displayName}
            fallbackText={(displayName || $t('profile.avatarFallback')).charAt(0)}
            onChange={handleAvatarChange}
          />
        </div>

        <div class="info-section">
          {#if isEditing}
            {#if saveError}
              <p class="edit-error" role="alert">{saveError}</p>
            {/if}
            {#if mintedName}
              <p class="edit-label">{$t('profile.nameLabel')}</p>
              <p class="edit-bound-name">{mintedName}</p>
            {:else}
              <label class="edit-label" for="edit-name">{$t('profile.nameLabel')}</label>
              <input
                id="edit-name"
                type="text"
                class="edit-input"
                bind:value={editName}
                placeholder={$t('profile.displayNamePlaceholder')}
                disabled={savingProfile}
              />
            {/if}
            {#if mintedName}
              <p class="handle-badge">{$t('profile.handleBadge', { values: { name: mintedName } })}</p>
            {/if}
            <label class="edit-label" for="edit-about">{$t('profile.aboutLabel')}</label>
            <textarea
              id="edit-about"
              class="edit-textarea"
              bind:value={editAbout}
              placeholder={$t('profile.bioPlaceholder')}
              rows="3"
              disabled={savingProfile}
            ></textarea>
            <p class="avatar-guidance">{$t('profile.crop.guidance')}</p>
          {:else}
            <h2><VerifiedName npub={userNpub} /></h2>
            {#if mintedName}
              <p class="handle-badge">{$t('profile.handleBadge', { values: { name: mintedName } })}</p>
            {/if}
            {#if profile && profile.nickname}
              <p class="nickname">{$t('profile.aka')} "{profile.nickname}"</p>
            {/if}
            {#if profile && profile.nip05}
              <p class="nip05">✓ {profile.nip05}</p>
            {/if}
            {#if profile && profile.about}
              <p class="about">{profile.about}</p>
            {/if}
            {#if profile && profile.website}
              <a
                href={profile.website}
                target="_blank"
                rel="external noopener noreferrer"
                class="website"
                onclick={(e) => { e.preventDefault(); openExternalUrl(profile.website!); }}
              >
                🌐 {profile.website}
              </a>
            {/if}
            {#if profile && (profile.lud16 || profile.lud06)}
              <p class="lightning">⚡ {profile.lud16 || profile.lud06}</p>
            {/if}
          {/if}
        </div>
      </div>

      <PactoIdRow npub={userNpub} {displayName} />
    </div>
  {/if}
</section>


<style>
  .profile-identity {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .profile-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }

  .profile-head h1 {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--text-primary);
    min-width: 0;
  }

  .profile-head-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .profile-head-actions :global(.profile-edit-btn) {
    flex-shrink: 0;
  }

  .identity-card {
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
    padding: 20px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .identity-row {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    align-items: flex-start;
    min-width: 0;
  }

  .handle-badge {
    margin: 0;
    color: var(--brand);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .error-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 32px 16px;
    color: var(--danger);
  }

  .profile-restore-spinner {
    width: 16px;
    height: 16px;
    border: 2px solid var(--border-subtle);
    border-top-color: var(--brand);
    border-radius: 50%;
    animation: spin 1s linear infinite;
    flex-shrink: 0;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .error-detail {
    color: var(--text-muted);
    font-size: 0.875rem;
    margin-top: 8px;
  }

  .profile-load-error {
    margin: 0;
    color: var(--danger);
  }

  .profile-load-error p {
    margin: 0;
  }

  .profile-banner {
    width: 100%;
    height: 200px;
    border-radius: 8px;
    overflow: hidden;
    background: var(--bg-elevated);
  }

  .banner-img {
    width: 100%;
    height: 100%;
    max-height: 200px;
    object-fit: cover;
    display: block;
  }

  .banner-placeholder {
    width: 100%;
    height: 200px;
    background: linear-gradient(135deg, var(--bg-elevated) 0%, var(--bg-hover) 100%);
  }

  .avatar-section {
    display: flex;
    flex-shrink: 0;
  }

  .info-section {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .info-section h2 {
    color: var(--text-primary);
    font-size: 1.5rem;
    font-weight: 600;
    margin: 0;
  }

  .nickname {
    color: var(--text-muted);
    font-style: italic;
    margin: 0;
  }

  .nip05 {
    color: var(--success);
    font-size: 0.875rem;
    margin: 0;
  }

  .about {
    color: var(--text-secondary);
    line-height: 1.5;
    margin: 0;
    max-width: 58ch;
  }

  .website {
    color: var(--brand);
    text-decoration: none;
    font-size: 0.9375rem;
  }

  .website:hover {
    text-decoration: underline;
  }

  .lightning {
    color: var(--warning);
    font-size: 0.9375rem;
    margin: 0;
    font-family: monospace;
  }

  .edit-error {
    color: var(--danger);
    font-size: 0.875rem;
    margin: 0 0 12px 0;
  }

  .edit-bound-name {
    margin: 0 0 12px;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .edit-label {
    display: block;
    color: var(--text-secondary);
    font-size: 0.875rem;
    margin: 12px 0 4px 0;
  }

  .edit-input,
  .edit-textarea {
    width: 100%;
    padding: 10px 12px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text-primary);
    font-size: 0.9375rem;
    outline: none;
  }

  .edit-input:focus,
  .edit-textarea:focus {
    border-color: var(--brand);
  }

  .edit-input:disabled,
  .edit-textarea:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .edit-textarea {
    resize: vertical;
    min-height: 72px;
  }

  .avatar-guidance {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .btn-cancel-edit {
    padding: 8px 14px;
    background: transparent;
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
    outline: none;
  }

  .btn-cancel-edit:hover:not(:disabled) {
    background: var(--border-subtle);
    color: var(--text-primary);
  }

  .btn-cancel-edit:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .btn-save-edit {
    padding: 8px 14px;
    background: var(--brand);
    color: var(--on-brand);
    border: none;
    border-radius: 6px;
    font-size: 0.875rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    outline: none;
  }

  .btn-save-edit:hover:not(:disabled) {
    background: var(--brand-hover);
  }

  .btn-save-edit:disabled {
    opacity: 0.85;
    cursor: wait;
  }
</style>
