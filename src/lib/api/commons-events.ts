import { invoke } from './index';

export type CommonsPublicEventPlace = 'online' | 'offline';

export interface CommonsPublicEventDto {
  eventId: string;
  dTag: string;
  authorNpub: string;
  authorPubkey: string;
  kind: 31922 | 31923;
  title: string;
  summary: string;
  startUnix: number | null;
  endUnix: number | null;
  startDate: string | null;
  endDate: string | null;
  startTzid: string;
  place: CommonsPublicEventPlace;
  onlineLink: string | null;
  regionCode: string | null;
  tags: string[];
  status: string;
  expiresAt: number;
  squadId: string;
  squadName: string | null;
  squadIconUrl: string | null;
  mlsGroupId: string | null;
  mlsEventId: string | null;
  createdAt: number;
  updatedAt: number;
  cancelled: boolean;
  rsvpAccepted: number;
  rsvpTentative: number;
  rsvpDeclined: number;
  myRsvp: string | null;
}

export interface CommonsPublishPublicEventInput {
  squadId: string;
  squadName: string;
  squadIconUrl?: string | null;
  mlsGroupId: string;
  mlsEventId: string;
  title: string;
  summary: string;
  allDay: boolean;
  startUnix?: number | null;
  endUnix?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  startTzid: string;
  place: CommonsPublicEventPlace;
  onlineLink?: string | null;
  regionCode?: string | null;
  tags?: string[];
}

export interface CommonsPublicEventRsvpDto {
  eventId: string;
  requesterNpub: string;
  status: string;
  approval: string;
  createdAt: number;
  updatedAt: number;
}

export interface CommonsApproveRsvpResult {
  requesterNpub: string;
  address: string;
}

export async function publishCommonsPublicEvent(
  input: CommonsPublishPublicEventInput
): Promise<CommonsPublicEventDto> {
  return invoke<CommonsPublicEventDto>('commons_publish_public_event', { input });
}

export async function updateCommonsPublicEvent(
  input: CommonsPublishPublicEventInput
): Promise<CommonsPublicEventDto> {
  return invoke<CommonsPublicEventDto>('commons_update_public_event', { input });
}

export async function cancelCommonsPublicEvent(params: {
  squadId: string;
  mlsGroupId: string;
  mlsEventId: string;
}): Promise<void> {
  await invoke('commons_cancel_public_event', params);
}

export async function listCachedCommonsPublicEvents(
  limit?: number
): Promise<CommonsPublicEventDto[]> {
  return invoke<CommonsPublicEventDto[]>('commons_list_cached_public_events', {
    limit: limit ?? null,
  });
}

export async function fetchCommonsPublicEvents(limit?: number): Promise<CommonsPublicEventDto[]> {
  return invoke<CommonsPublicEventDto[]>('commons_fetch_public_events', {
    limit: limit ?? null,
  });
}

export async function publishCommonsPublicEventRsvp(params: {
  eventId: string;
  dTag: string;
  authorPubkeyHex: string;
  kind: number;
  status: 'accepted' | 'declined' | 'tentative';
}): Promise<void> {
  await invoke('commons_publish_public_event_rsvp', {
    eventId: params.eventId,
    dTag: params.dTag,
    authorPubkeyHex: params.authorPubkeyHex,
    kind: params.kind,
    status: params.status,
  });
}

export async function recordCommonsPublicEventRsvp(
  eventId: string,
  status: 'accepted' | 'declined' | 'tentative'
): Promise<void> {
  await invoke('commons_record_public_event_rsvp', { eventId, status });
}

export async function listCommonsPublicEventRsvps(
  eventId: string
): Promise<CommonsPublicEventRsvpDto[]> {
  return invoke<CommonsPublicEventRsvpDto[]>('commons_list_public_event_rsvps', { eventId });
}

export async function approveCommonsPublicEventRsvp(params: {
  eventId: string;
  requesterNpub: string;
  approve: boolean;
}): Promise<CommonsApproveRsvpResult> {
  return invoke<CommonsApproveRsvpResult>('commons_approve_public_event_rsvp', params);
}

export async function getCommonsPublicEventMemberAddress(eventId: string): Promise<string> {
  return invoke<string>('commons_public_event_member_address', { eventId });
}

export async function getCommonsPublicEventForMls(
  mlsGroupId: string,
  mlsEventId: string
): Promise<CommonsPublicEventDto | null> {
  return invoke<CommonsPublicEventDto | null>('commons_get_public_event_for_mls', {
    mlsGroupId,
    mlsEventId,
  });
}
