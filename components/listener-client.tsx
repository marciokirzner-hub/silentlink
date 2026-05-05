"use client";

import { useEffect, useRef, useState } from "react";
import { safeJson } from "../lib/utils";
import type { SilentLinkEvent } from "../lib/event-store";
import type { ServerMessage } from "../lib/protocol";

type EventResponse = {
  event: SilentLinkEvent;
};

export function ListenerClient({ eventId }: { eventId: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const listenerIdRef = useRef("");
  const isMountedRef = useRef(true);
  const intentionalSocketCloseRef = useRef(false);
  const hasJoinedRef = useRef(false);
  const reconnectAttemptRef = useRef(0);

  const [status, setStatus] = useState<"connecting" | "live" | "reconnecting" | "error">(
    "connecting",
  );
  const [error, setError] = useState("");
  const [hasJoined, setHasJoined] = useState(false);
  const [needsPlaybackTap, setNeedsPlaybackTap] = useState(false);
  const [eventName, setEventName] = useState("SilentLink");
  const [channelName, setChannelName] = useState("Main Channel");
  const [listenerCount, setListenerCount] = useState(0);
  const [organizerOnline, setOrganizerOnline] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    intentionalSocketCloseRef.current = false;
    void loadEvent();
    connectSocket();

    return () => {
      isMountedRef.current = false;
      cleanupPeer();
      intentionalSocketCloseRef.current = true;
      socketRef.current?.close();
      if (reconnectTimeoutRef.current) {
        window.clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [eventId]);

  async function loadEvent() {
    try {
      const payload = await safeJson<EventResponse>(
        await fetch(`/api/events/${eventId}`, {
          cache: "no-store",
        }),
      );

      setEventName(payload.event.name);
      setChannelName(payload.event.channelName);
      setListenerCount(payload.event.listenerCount);
      setOrganizerOnline(payload.event.organizerOnline);
    } catch {
      setStatus("error");
      setError("Event not found.");
    }
  }

  function connectSocket() {
    intentionalSocketCloseRef.current = true;
    socketRef.current?.close();
    intentionalSocketCloseRef.current = false;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws`);
    socketRef.current = socket;

    socket.addEventListener("open", () => {
      reconnectAttemptRef.current = 0;
      setStatus(hasJoinedRef.current ? "reconnecting" : "connecting");
      socket.send(
        JSON.stringify({
          type: "listener:hello",
          eventId,
        }),
      );
    });

    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data) as ServerMessage;
      handleServerMessage(message);
    });

    socket.addEventListener("close", () => {
      if (!intentionalSocketCloseRef.current && isMountedRef.current) {
        scheduleReconnect();
      }
    });

    socket.addEventListener("error", () => {
      setStatus("error");
      setError("Signaling connection failed.");
    });
  }

  function handleServerMessage(message: ServerMessage) {
    if (message.type === "listener:welcome") {
      listenerIdRef.current = message.listenerId;
      setEventName(message.event.name);
      setChannelName(message.event.channelName);
      setListenerCount(message.event.listenerCount);
      setOrganizerOnline(message.event.organizerOnline);
      setStatus(hasJoinedRef.current ? "reconnecting" : "connecting");
      return;
    }

    if (message.type === "event:listener-count") {
      setListenerCount(message.listenerCount);
      return;
    }

    if (message.type === "event:organizer-status") {
      setOrganizerOnline(message.online);
      if (!message.online && hasJoinedRef.current) {
        scheduleReconnect();
      }
      return;
    }

    if (message.type === "signal:offer") {
      void answerOffer(message.listenerId, message.sdp);
      return;
    }

    if (message.type === "signal:ice-candidate" && message.source === "organizer") {
      void peerConnectionRef.current?.addIceCandidate(message.candidate);
      return;
    }

    if (message.type === "error") {
      setStatus("error");
      setError(message.message);
    }
  }

  async function answerOffer(listenerId: string, offer: RTCSessionDescriptionInit) {
    cleanupPeer();
    setError("");
    setStatus(hasJoinedRef.current ? "reconnecting" : "connecting");

    const connection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    peerConnectionRef.current = connection;

    connection.ontrack = async (event) => {
      const [stream] = event.streams;
      if (audioRef.current) {
        audioRef.current.srcObject = stream;
        try {
          await audioRef.current.play();
          setNeedsPlaybackTap(false);
        } catch {
          setNeedsPlaybackTap(true);
        }
      }
      hasJoinedRef.current = true;
      setHasJoined(true);
      setStatus("live");
    };

    connection.onicecandidate = (event) => {
      const socket = socketRef.current;
      if (!event.candidate || !socket || socket.readyState !== WebSocket.OPEN) {
        return;
      }

      socket.send(
        JSON.stringify({
          type: "signal:ice-candidate",
          listenerId,
          candidate: event.candidate.toJSON(),
          source: "listener",
        }),
      );
    };

    connection.onconnectionstatechange = () => {
      const nextState = connection.connectionState;
      if (nextState === "connected") {
        setStatus("live");
      }

      if (nextState === "disconnected" || nextState === "failed") {
        scheduleReconnect();
      }
    };

    await connection.setRemoteDescription(offer);
    const answer = await connection.createAnswer();
    await connection.setLocalDescription(answer);

    socketRef.current?.send(
      JSON.stringify({
        type: "signal:answer",
        listenerId,
        sdp: answer,
      }),
    );
  }

  function cleanupPeer() {
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
  }

  function scheduleReconnect() {
    if (!isMountedRef.current) {
      return;
    }

    cleanupPeer();
    setStatus("reconnecting");

    if (reconnectTimeoutRef.current) {
      window.clearTimeout(reconnectTimeoutRef.current);
    }

    const delay = Math.min(1000 * 2 ** reconnectAttemptRef.current, 8000);
    reconnectAttemptRef.current += 1;

    reconnectTimeoutRef.current = window.setTimeout(() => {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: "listener:request-offer",
          }),
        );
      } else {
        connectSocket();
      }
    }, delay);
  }

  async function joinAudio() {
    hasJoinedRef.current = true;
    setHasJoined(true);
    setError("");

    if (audioRef.current?.srcObject) {
      try {
        await audioRef.current.play();
        setNeedsPlaybackTap(false);
      } catch {
        setNeedsPlaybackTap(true);
      }
    }

    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: "listener:request-offer",
        }),
      );
      setStatus("connecting");
    } else {
      connectSocket();
    }
  }

  return (
    <main className="listener-shell">
      <section className="listener-panel">
        <div className="listener-hero">
          <p className="eyebrow">SilentLink</p>
          <h1>{eventName}</h1>
          <p className="listener-channel">{channelName}</p>
          <div className="listener-status-row">
            <span className="status-pill">{status}</span>
            <span className="listener-count-tag">{listenerCount} listeners here</span>
          </div>
          <p className="listener-copy">
            Plug in your headphones, keep this tab open, and tap the button below to
            lock onto the live channel.
          </p>
        </div>

        <button type="button" className="join-button" onClick={joinAudio}>
          {needsPlaybackTap ? "Play Live Audio" : hasJoined ? "Reconnect Audio" : "Join Live Audio"}
        </button>

        <div className="listener-card-row">
          <div className="card-note">
            <strong>Organizer</strong>
            <span>{organizerOnline ? "Online" : "Offline"}</span>
          </div>
          <div className="card-note">
            <strong>Event ID</strong>
            <span>{eventId}</span>
          </div>
        </div>

        {error ? <p className="error-text">{error}</p> : null}

        <audio ref={audioRef} autoPlay playsInline controls className="audio-player" />
      </section>
    </main>
  );
}
