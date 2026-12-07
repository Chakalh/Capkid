import type { CapKidPersistedData } from '../types/capkid';
import { sanitizeSyncPayload } from './SecuritySanitizer';

const CHANNEL_NAME = 'capkid_realtime_family_sync';

export interface SyncMessage {
  type: 'STATE_SYNC';
  senderId: string;
  payload: CapKidPersistedData;
}

export function createSyncService(onRemoteUpdate: (data: CapKidPersistedData) => void) {
  const senderId = `client_${Math.random().toString(36).slice(2, 8)}`;
  let channel: BroadcastChannel | null = null;

  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<SyncMessage>) => {
      if (event.origin && event.origin !== window.location.origin) {
        return;
      }
      if (event.data?.type === 'STATE_SYNC' && event.data.senderId !== senderId) {
        const cleanPayload = sanitizeSyncPayload(event.data.payload);
        if (cleanPayload) {
          onRemoteUpdate(cleanPayload);
        }
      }
    };
  }

  return {
    broadcast(payload: CapKidPersistedData) {
      if (!channel) return;
      try {
        const msg: SyncMessage = { type: 'STATE_SYNC', senderId, payload };
        channel.postMessage(msg);
      } catch {
        // Ignore serialization edge cases
      }
    },
    destroy() {
      channel?.close();
      channel = null;
    },
  };
}
