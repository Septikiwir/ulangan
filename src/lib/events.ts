export type PortalEventType =
  | "exam_updated"
  | "announcement_updated"
  | "settings_updated";

export interface PortalEventPayload {
  type: PortalEventType;
  classIds?: number[];
  examPublicId?: string;
  serverTime: string;
}

type Listener = (event: PortalEventPayload) => void;

type GlobalEventsState = {
  __portalEventListeners?: Set<Listener>;
  __portalCacheEpoch?: number;
};

const globalForEvents = globalThis as unknown as GlobalEventsState;

export function getPortalCacheEpoch(): number {
  return globalForEvents.__portalCacheEpoch ?? 0;
}

export function bumpPortalCacheEpoch(): void {
  globalForEvents.__portalCacheEpoch = (globalForEvents.__portalCacheEpoch ?? 0) + 1;
}

function getListeners(): Set<Listener> {
  if (!globalForEvents.__portalEventListeners) {
    globalForEvents.__portalEventListeners = new Set<Listener>();
  }
  return globalForEvents.__portalEventListeners;
}

export function subscribePortalEvents(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function broadcastPortalEvent(
  event: Omit<PortalEventPayload, "serverTime">
): void {
  bumpPortalCacheEpoch();
  const payload: PortalEventPayload = {
    ...event,
    serverTime: new Date().toISOString(),
  };
  for (const listener of getListeners()) {
    try {
      listener(payload);
    } catch {
      // Never allow one disconnected listener to break other subscribers
    }
  }
}
