import { invoke } from './index';

export type SquadDocProvider = 'cryptpad' | 'google' | 'zoho' | 'notion' | 'etherpad' | 'other';

export type SquadDocLinkStatus = 'ok' | 'not_found' | 'needs_login' | 'broken' | 'unreachable';

export interface SquadDocInput {
  url: string;
  title: string;
  channelId: string | null;
  note: string | null;
}

export interface SquadDocPreviewInput {
  title: string | null;
  faviconDataUrl: string | null;
}

/** Replica row (`list_squad_docs`); hidden rows are omitted by the backend. */
export interface SquadDocDto {
  id: string;
  parentId: string;
  mlsGroupId: string;
  /** Raw URL, fragment included. Display through `maskDocUrl`. */
  url: string;
  title: string;
  provider: SquadDocProvider;
  channelId: string | null;
  note: string | null;
  /** Stored MLS signer of the add. */
  authorNpub: string;
  createdAtMs: number;
  updatedAtMs: number;
  updatedByNpub: string;
  /** Caller is the author or a current MLS admin. */
  canEdit: boolean;
  previewTitle?: string | null;
  faviconDataUrl?: string | null;
  linkStatus?: SquadDocLinkStatus | null;
  lastCheckedAtMs?: number | null;
}

export interface SquadDocProbe {
  title: string | null;
  faviconDataUrl: string | null;
  status: SquadDocLinkStatus;
}

/** Payload of the `squad_doc_replica_updated` event. */
export interface SquadDocReplicaUpdated {
  parentId: string;
  docId: string | null;
}

export const SQUAD_DOC_REPLICA_UPDATED = 'squad_doc_replica_updated';

export async function listSquadDocs(parentId: string): Promise<SquadDocDto[]> {
  return await invoke<SquadDocDto[]>('list_squad_docs', { parentId });
}

/** Posts the doc-added card. `docId` is minted by the caller so a retry reuses it. */
export async function sendSquadDocAdd(params: {
  mlsGroupId: string;
  parentId: string;
  docId: string;
  doc: SquadDocInput;
  preview?: SquadDocPreviewInput | null;
}): Promise<void> {
  await invoke('send_squad_doc_add', params);
}

export async function sendSquadDocUpdate(params: {
  mlsGroupId: string;
  parentId: string;
  docId: string;
  doc: SquadDocInput;
}): Promise<void> {
  await invoke('send_squad_doc_update', params);
}

export async function sendSquadDocRemove(params: {
  mlsGroupId: string;
  parentId: string;
  docId: string;
}): Promise<void> {
  await invoke('send_squad_doc_remove', params);
}

/** Opt-in fetch from this device. Fragment and secret query pairs are stripped in Rust. */
export async function fetchSquadDocPreview(url: string): Promise<SquadDocProbe> {
  return await invoke<SquadDocProbe>('fetch_squad_doc_preview', { url });
}

export async function checkSquadDocLink(params: {
  mlsGroupId: string;
  parentId: string;
  docId: string;
}): Promise<SquadDocProbe> {
  return await invoke<SquadDocProbe>('check_squad_doc_link', params);
}

export async function markSquadDocBroken(params: {
  mlsGroupId: string;
  parentId: string;
  docId: string;
}): Promise<void> {
  await invoke('mark_squad_doc_broken', params);
}
