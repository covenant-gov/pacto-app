import { parseDateTime, toZoned } from '@internationalized/date';
import {
  publishCommonsPublicEvent,
  updateCommonsPublicEvent,
  type CommonsPublishPublicEventInput,
} from '../api/commons-events';
import type { SquadEventFormValues } from '../squad/squad-event-form';
import { addCivilDays } from '../squad/squad-event-form';

function civilToUnix(civil: string, tzid: string): number | null {
  try {
    return Math.floor(
      toZoned(parseDateTime(civil.slice(0, 16)), tzid, 'earlier').toDate().getTime() / 1000
    );
  } catch {
    return null;
  }
}

export function buildCommonsPublicEventInput(params: {
  values: SquadEventFormValues;
  squadId: string;
  squadName: string;
  squadIconUrl?: string | null;
  mlsGroupId: string;
  mlsEventId: string;
}): CommonsPublishPublicEventInput {
  const { values } = params;
  const allDay = values.allDay;
  let startUnix: number | null = null;
  let endUnix: number | null = null;
  let startDate: string | null = null;
  let endDate: string | null = null;
  if (allDay) {
    startDate = values.start.trim().slice(0, 10);
    const endRaw = values.end.trim().slice(0, 10);
    endDate = endRaw ? (endRaw === startDate ? null : addCivilDays(endRaw, 1)) : null;
  } else {
    startUnix = civilToUnix(values.start, values.startTzid);
    endUnix = values.end.trim() ? civilToUnix(values.end, values.startTzid) : null;
  }
  return {
    squadId: params.squadId,
    squadName: params.squadName,
    squadIconUrl: params.squadIconUrl ?? null,
    mlsGroupId: params.mlsGroupId,
    mlsEventId: params.mlsEventId,
    title: values.title.trim(),
    summary: values.summary.trim(),
    allDay,
    startUnix,
    endUnix,
    startDate,
    endDate,
    startTzid: values.startTzid,
    place: values.place,
    onlineLink: values.place === 'online' ? values.link.trim() : null,
    regionCode: values.place === 'offline' ? values.publicRegionCode : values.publicRegionCode,
    tags: values.publicTags,
  };
}

export async function syncCommonsPublicEvent(params: {
  values: SquadEventFormValues;
  squadId: string;
  squadName: string;
  squadIconUrl?: string | null;
  mlsGroupId: string;
  mlsEventId: string;
  isUpdate: boolean;
}): Promise<void> {
  if (!params.values.makePublic || params.values.weekly) return;
  const input = buildCommonsPublicEventInput(params);
  if (params.isUpdate) {
    await updateCommonsPublicEvent(input);
  } else {
    await publishCommonsPublicEvent(input);
  }
}
