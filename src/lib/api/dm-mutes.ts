import { invoke } from '@tauri-apps/api/core';

export type DmChatMuteDto = {
  chatId: string;
  mutedUntil: number | null;
};

export async function setDmChatMute(
  chatId: string,
  mutedUntil: number | null,
): Promise<void> {
  await invoke('set_dm_chat_mute', { chatId, mutedUntil });
}

export async function clearDmChatMute(chatId: string): Promise<void> {
  await invoke('clear_dm_chat_mute', { chatId });
}

export async function listDmChatMutes(): Promise<DmChatMuteDto[]> {
  return invoke<DmChatMuteDto[]>('list_dm_chat_mutes');
}
