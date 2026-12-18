// Shared between the game page and the phone controller page.

// Prefix for PeerJS ids so our short room codes don't clash with other apps
// on the public PeerJS server.
export const PEER_PREFIX = 'fsphone-v1-';

// No 0/O/1/I/L so codes are easy to read and type.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeRoomCode(length = 5) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function normalizeRoomCode(text) {
  return (text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
