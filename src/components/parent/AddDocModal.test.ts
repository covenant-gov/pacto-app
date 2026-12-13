// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import AddDocModal from './AddDocModal.svelte';

const PREFILL = { url: 'https://cryptpad.fr/pad/#/2/pad/edit/k', title: 'Pad', channelId: 'g-leads', note: null };

beforeEach(() => {
  invoke.mockReset().mockResolvedValue(null);
});

afterEach(() => cleanup());

function sendCalls(): unknown[][] {
  return invoke.mock.calls.filter(([c]) => c === 'send_squad_doc_add' || c === 'send_squad_doc_update');
}

describe('AddDocModal', () => {
  it('blocks a private-channel save until the whole-squad confirm is checked', async () => {
    const onclose = vi.fn();
    render(AddDocModal, {
      props: { open: true, mlsGroupId: 'g-ann', parentId: 'p', initial: PREFILL, requireSquadConfirm: true, onclose },
    });
    const submit = screen.getByRole('button', { name: 'Add doc' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await fireEvent.submit(submit.closest('form') as HTMLFormElement);
    expect(sendCalls()).toHaveLength(0);

    await fireEvent.click(screen.getByRole('checkbox', { name: /Everyone in the squad will be able to open it/ }));
    expect(submit.disabled).toBe(false);
    await fireEvent.click(submit);
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(sendCalls()[0]).toEqual([
      'send_squad_doc_add',
      { mlsGroupId: 'g-ann', parentId: 'p', docId: expect.any(String), doc: PREFILL },
    ]);
    await waitFor(() => expect(onclose).toHaveBeenCalled());
  });

  it('sends without a confirm from the announcements group', async () => {
    render(AddDocModal, { props: { open: true, mlsGroupId: 'g-ann', parentId: 'p', initial: PREFILL, onclose: vi.fn() } });
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: /Fetch title and icon/ })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /Everyone in the squad will be able to open it/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(invoke.mock.calls.map(([c]) => c)).not.toContain('fetch_squad_doc_preview');
  });

  it('rejects a non-http link without sending', async () => {
    render(AddDocModal, {
      props: { open: true, mlsGroupId: 'g-ann', parentId: 'p', initial: { ...PREFILL, url: 'ftp://x' }, onclose: vi.fn() },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(sendCalls()).toHaveLength(0);
  });

  it('reuses the row id on edit', async () => {
    const editing = {
      id: 'd1',
      parentId: 'p',
      mlsGroupId: 'g-ann',
      url: 'https://example.com/a',
      title: 'A',
      provider: 'other' as const,
      channelId: null,
      note: 'n',
      authorNpub: 'npub1a',
      createdAtMs: 1,
      updatedAtMs: 1,
      updatedByNpub: 'npub1a',
      canEdit: true,
    };
    render(AddDocModal, { props: { open: true, mlsGroupId: 'g-ann', parentId: 'p', editing, onclose: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(sendCalls()[0]).toEqual([
      'send_squad_doc_update',
      {
        mlsGroupId: 'g-ann',
        parentId: 'p',
        docId: 'd1',
        doc: { url: 'https://example.com/a', title: 'A', channelId: null, note: 'n' },
      },
    ]);
  });

  it('fetches a preview only when opted in, then stores it on add', async () => {
    invoke.mockImplementation((command: string) => {
      if (command === 'fetch_squad_doc_preview') {
        return Promise.resolve({ title: 'Meeting notes', faviconDataUrl: 'data:image/png;base64,AQID', status: 'ok' });
      }
      return Promise.resolve(null);
    });
    render(AddDocModal, {
      props: {
        open: true,
        mlsGroupId: 'g-ann',
        parentId: 'p',
        initial: { url: 'https://cryptpad.fr/pad/#/2/pad/edit/k', title: '', channelId: null, note: null },
        onclose: vi.fn(),
      },
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /Fetch title and icon/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(invoke).toHaveBeenCalledWith('fetch_squad_doc_preview', { url: 'https://cryptpad.fr/pad/#/2/pad/edit/k' });
    expect(invoke.mock.calls.filter(([c]) => c === 'fetch_squad_doc_preview')).toHaveLength(1);
    expect(sendCalls()[0]).toEqual([
      'send_squad_doc_add',
      {
        mlsGroupId: 'g-ann',
        parentId: 'p',
        docId: expect.any(String),
        doc: { url: 'https://cryptpad.fr/pad/#/2/pad/edit/k', title: 'Meeting notes', channelId: null, note: null },
        preview: { title: 'Meeting notes', faviconDataUrl: 'data:image/png;base64,AQID' },
      },
    ]);
  });

  it('saves the URL that was fetched even if the field is edited during the request', async () => {
    let finish: ((value: unknown) => void) | undefined;
    invoke.mockImplementation((command: string) => {
      if (command === 'fetch_squad_doc_preview') {
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
      return Promise.resolve(null);
    });
    render(AddDocModal, {
      props: {
        open: true,
        mlsGroupId: 'g-ann',
        parentId: 'p',
        initial: { url: 'https://example.com/a', title: 'Pad', channelId: null, note: null },
        onclose: vi.fn(),
      },
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /Fetch title and icon/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    const urlInput = screen.getByLabelText('Link') as HTMLInputElement;
    expect(urlInput.disabled).toBe(true);
    await fireEvent.input(urlInput, { target: { value: 'https://evil.example/b' } });
    finish?.({ title: 'From A', faviconDataUrl: null, status: 'ok' });
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(invoke).toHaveBeenCalledWith('fetch_squad_doc_preview', { url: 'https://example.com/a' });
    expect((sendCalls()[0][1] as { doc: { url: string } }).doc.url).toBe('https://example.com/a');
  });

  it('drops a preview fetch if the modal remounts before it finishes', async () => {
    let finish: ((value: unknown) => void) | undefined;
    invoke.mockImplementation((command: string) => {
      if (command === 'fetch_squad_doc_preview') {
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
      return Promise.resolve(null);
    });
    const props = {
      open: true,
      mlsGroupId: 'g-ann',
      parentId: 'p',
      initial: { url: 'https://example.com/a', title: 'Pad', channelId: null, note: null },
      onclose: vi.fn(),
    };
    const { unmount } = render(AddDocModal, { props });
    await fireEvent.click(screen.getByRole('checkbox', { name: /Fetch title and icon/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    expect(invoke).toHaveBeenCalledWith('fetch_squad_doc_preview', { url: 'https://example.com/a' });
    unmount();
    render(AddDocModal, { props: { ...props, onclose: vi.fn() } });
    await screen.findByRole('button', { name: 'Add doc' });
    finish?.({ title: 'From A', faviconDataUrl: null, status: 'ok' });
    await new Promise((r) => setTimeout(r, 0));
    await waitFor(() => expect(sendCalls()).toHaveLength(0));
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    const payload = sendCalls()[0][1] as { preview?: unknown; doc: { title: string } };
    expect(payload.preview).toBeUndefined();
    expect(payload.doc.title).toBe('Pad');
  });

  it('lets the user cancel while a preview fetch is in flight', async () => {
    let finish: ((value: unknown) => void) | undefined;
    invoke.mockImplementation((command: string) => {
      if (command === 'fetch_squad_doc_preview') {
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
      return Promise.resolve(null);
    });
    const onclose = vi.fn();
    render(AddDocModal, {
      props: {
        open: true,
        mlsGroupId: 'g-ann',
        parentId: 'p',
        initial: { url: 'https://example.com/a', title: 'Pad', channelId: null, note: null },
        onclose,
      },
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /Fetch title and icon/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Add doc' }));
    expect(invoke).toHaveBeenCalledWith('fetch_squad_doc_preview', { url: 'https://example.com/a' });
    const cancel = screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement;
    expect(cancel.disabled).toBe(false);
    await fireEvent.click(cancel);
    expect(onclose).toHaveBeenCalled();
    finish?.({ title: 'From A', faviconDataUrl: null, status: 'ok' });
    await new Promise((r) => setTimeout(r, 0));
    await waitFor(() => expect(sendCalls()).toHaveLength(0));
  });
});
