export type SilentLinkEvent = {
  id: string;
  name: string;
  channelName: string;
  createdAt: number;
  listenerCount: number;
  organizerOnline: boolean;
};

declare global {
  var __silentLinkEvents__: Map<string, SilentLinkEvent> | undefined;
}

const EVENT_TTL_MS = 1000 * 60 * 60 * 6;

function getStore() {
  if (!globalThis.__silentLinkEvents__) {
    globalThis.__silentLinkEvents__ = new Map<string, SilentLinkEvent>();
  }

  return globalThis.__silentLinkEvents__;
}

function pruneEvents() {
  const now = Date.now();

  for (const [eventId, event] of getStore().entries()) {
    if (now - event.createdAt > EVENT_TTL_MS) {
      getStore().delete(eventId);
    }
  }
}

export function createEvent(name: string, channelName: string) {
  pruneEvents();

  const id = crypto.randomUUID().slice(0, 8).toUpperCase();
  const event: SilentLinkEvent = {
    id,
    name,
    channelName,
    createdAt: Date.now(),
    listenerCount: 0,
    organizerOnline: false,
  };

  getStore().set(id, event);
  return event;
}

export function getEvent(eventId: string) {
  pruneEvents();
  return getStore().get(eventId) ?? null;
}

export function setOrganizerOnline(eventId: string, online: boolean) {
  const event = getEvent(eventId);
  if (!event) {
    return null;
  }

  event.organizerOnline = online;
  return event;
}

export function setListenerCount(eventId: string, listenerCount: number) {
  const event = getEvent(eventId);
  if (!event) {
    return null;
  }

  event.listenerCount = listenerCount;
  return event;
}
