import type { SilentLinkEvent } from "@/lib/event-store";

export type ClientMessage =
  | {
      type: "organizer:hello";
      eventId: string;
    }
  | {
      type: "listener:hello";
      eventId: string;
    }
  | {
      type: "listener:request-offer";
    }
  | {
      type: "signal:offer";
      listenerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "signal:answer";
      listenerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "signal:ice-candidate";
      listenerId: string;
      candidate: RTCIceCandidateInit;
      source: "organizer" | "listener";
    };

export type ServerMessage =
  | {
      type: "event:created";
      event: SilentLinkEvent;
    }
  | {
      type: "organizer:state";
      event: SilentLinkEvent;
      activeListenerIds: string[];
    }
  | {
      type: "listener:welcome";
      event: SilentLinkEvent;
      listenerId: string;
    }
  | {
      type: "event:listener-count";
      listenerCount: number;
    }
  | {
      type: "event:organizer-status";
      online: boolean;
    }
  | {
      type: "listener:left";
      listenerId: string;
      listenerCount: number;
    }
  | {
      type: "signal:listener-ready";
      listenerId: string;
    }
  | {
      type: "signal:offer";
      listenerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "signal:answer";
      listenerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "signal:ice-candidate";
      listenerId: string;
      candidate: RTCIceCandidateInit;
      source: "organizer" | "listener";
    }
  | {
      type: "error";
      message: string;
    };

export function parseMessage(raw: string): ClientMessage | null {
  try {
    return JSON.parse(raw) as ClientMessage;
  } catch {
    return null;
  }
}

export function serializeMessage(message: ServerMessage) {
  return JSON.stringify(message);
}
