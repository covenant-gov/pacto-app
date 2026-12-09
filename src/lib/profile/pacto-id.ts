/** NIP-19 identity URI. There is no web profile link. */
export function pactoIdUri(npub: string): string {
  return `nostr:${npub.trim()}`;
}
