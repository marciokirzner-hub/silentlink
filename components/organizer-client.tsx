"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { safeJson } from "../lib/utils";
import type { SilentLinkEvent } from "../lib/event-store";
import type { ServerMessage } from "../lib/protocol";

type EventResponse = {
  event: SilentLinkEvent;
};

type DeviceOption = {
  deviceId: string;
  label: string;
};

export function OrganizerClient() {
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelAnimationRef = useRef<number | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const activeListenerIdsRef = useRef<Set<string>>(new Set());
  const reconnectTimerRef = useRef<number | null>(null);
  const intentionalSocketCloseRef = useRef(false);
  const isMountedRef = useRef(true);

  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [eventId, setEventId] = useState("");
  const [eventName, setEventName] = useState("SilentLink Rooftop Set");
  const [channelName, setChannelName] = useState("Main Channel");
  const [status, setStatus] = useState("Idle");
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [error, setError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [listenerCount, setListenerCount] = useState(0);
  const [level, setLevel] = useState(0);
  const [isEventReady, setIsEventReady] = useState(false);

  const listenerUrl = useMemo(() => {
    if (!eventId || typeof window === "undefined") {
      return "";
    }

    return `${window.location.origin}/listen/${eventId}`;
  }, [eventId]);

  useEffect(() => {
    isMountedRef.current = true;
    void loadDevices();
    return () => {
      isMountedRef.current = false;
      stopBroadcast();
      closeSocket();
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!listenerUrl) {
      setQrCodeUrl("");
      return;
    }

    void QRCode.toDataURL(listenerUrl, {
      margin: 1,
      width: 280,
      color: {
        dark: "#f7f1e8",
        light: "#00000000",
      },
    }).then(setQrCodeUrl);
  }, [listenerUrl]);

  function connectSocket(nextEventId: string) {
    intentionalSocketCloseRef.current = true;
    closeSocket();
    intentionalSocketCloseRef.current = false;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws`);
    socketRef.current = socket;

    socket.addEventListener("open", () => {
      socket.send(
        JSON.stringify({
          type: "organizer:hello",
          eventId: nextEventId,
        }),
      );
      setStatus(isBroadcasting ? "Waiting for listeners" : "Event ready");
    });

    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data) as ServerMessage;
      handleServerMessage(message);
    });

    socket.addEventListener("close", () => {
      if (!intentionalSocketCloseRef.current && isMountedRef.current) {
        setStatus("Organizer connection offline");
        scheduleReconnect(nextEventId);
      }
    });

    socket.addEventListener("error", () => {
      setError("WebSocket signaling failed.");
    });
  }

  function closeSocket() {
    socketRef.current?.close();
    socketRef.current = null;
  }

  function scheduleReconnect(nextEventId: string) {
    if (!isMountedRef.current) {
      return;
    }

    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
    }

    reconnectTimerRef.current = window.setTimeout(() => {
      connectSocket(nextEventId);
    }, 1500);
  }

  function handleServerMessage(message: ServerMessage) {
    if (message.type === "organizer:state") {
      setListenerCount(message.event.listenerCount);
      activeListenerIdsRef.current = new Set(message.activeListenerIds);

      if (streamRef.current) {
        for (const listenerId of message.activeListenerIds) {
          void createOfferForListener(listenerId);
        }
      }
      return;
    }

    if (message.type === "event:listener-count") {
      setListenerCount(message.listenerCount);
      return;
    }

    if (message.type === "listener:left") {
      setListenerCount(message.listenerCount);
      activeListenerIdsRef.current.delete(message.listenerId);
      destroyPeer(message.listenerId);
      return;
    }

    if (message.type === "signal:listener-ready") {
      activeListenerIdsRef.current.add(message.listenerId);
      if (streamRef.current) {
        void createOfferForListener(message.listenerId);
      }
      return;
    }

    if (message.type === "signal:answer") {
      const peer = peerConnectionsRef.current.get(message.listenerId);
      if (peer) {
        void peer.setRemoteDescription(message.sdp);
        setStatus("Live audio streaming");
      }
      return;
    }

    if (message.type === "signal:ice-candidate" && message.source === "listener") {
      const peer = peerConnectionsRef.current.get(message.listenerId);
      if (peer) {
        void peer.addIceCandidate(message.candidate);
      }
      return;
    }

    if (message.type === "error") {
      setError(message.message);
    }
  }

  async function loadDevices() {
    try {
      const warmupStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      warmupStream.getTracks().forEach((track) => track.stop());

      const deviceList = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = deviceList
        .filter((device) => device.kind === "audioinput")
        .map((device, index) => ({
          deviceId: device.deviceId,
          label: device.label || `Input ${index + 1}`,
        }));

      setDevices(audioInputs);
      if (!selectedDeviceId && audioInputs[0]) {
        setSelectedDeviceId(audioInputs[0].deviceId);
      }
    } catch (deviceError) {
      const message =
        deviceError instanceof Error ? deviceError.message : "Device access failed";
      setError(message);
    }
  }

  async function createEventRecord() {
    setError("");

    try {
      const payload = await safeJson<EventResponse>(
        await fetch("/api/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: eventName,
            channelName,
          }),
        }),
      );

      setEventId(payload.event.id);
      setListenerCount(payload.event.listenerCount);
      setIsEventReady(true);
      connectSocket(payload.event.id);
    } catch (createError) {
      const message =
        createError instanceof Error ? createError.message : "Could not create event.";
      setError(message);
    }
  }

  async function startBroadcast() {
    if (!eventId) {
      setError("Create the event before starting the stream.");
      return;
    }

    setIsStarting(true);
    setError("");
    setStatus("Requesting audio input");
    stopBroadcast();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedDeviceId
          ? {
              deviceId: { ideal: selectedDeviceId },
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            }
          : true,
      });

      streamRef.current = stream;

      startLevelMeter(stream);

      for (const listenerId of activeListenerIdsRef.current) {
        await createOfferForListener(listenerId);
      }

      setStatus("Waiting for listeners");
      setIsBroadcasting(true);
    } catch (broadcastError) {
      stopBroadcast();
      const message =
        broadcastError instanceof Error
          ? broadcastError.message
          : "Broadcast setup failed";
      setError(message);
      setStatus("Setup failed");
    } finally {
      setIsStarting(false);
    }
  }

  function startLevelMeter(stream: MediaStream) {
    stopLevelMeter();

    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;

    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);

    audioContextRef.current = context;
    analyserRef.current = analyser;

    const samples = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      const activeAnalyser = analyserRef.current;
      if (!activeAnalyser) {
        return;
      }

      activeAnalyser.getByteTimeDomainData(samples);

      let sumSquares = 0;
      for (const sample of samples) {
        const centered = (sample - 128) / 128;
        sumSquares += centered * centered;
      }

      const rms = Math.sqrt(sumSquares / samples.length);
      setLevel(Math.min(1, rms * 3.2));
      levelAnimationRef.current = window.requestAnimationFrame(tick);
    };

    levelAnimationRef.current = window.requestAnimationFrame(tick);
  }

  function stopLevelMeter() {
    if (levelAnimationRef.current) {
      window.cancelAnimationFrame(levelAnimationRef.current);
      levelAnimationRef.current = null;
    }

    analyserRef.current?.disconnect();
    analyserRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
    setLevel(0);
  }

  function destroyPeer(listenerId: string) {
    const peer = peerConnectionsRef.current.get(listenerId);
    peer?.close();
    peerConnectionsRef.current.delete(listenerId);
  }

  function stopBroadcast() {
    for (const listenerId of peerConnectionsRef.current.keys()) {
      destroyPeer(listenerId);
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    stopLevelMeter();
    setIsBroadcasting(false);
    if (isEventReady) {
      setStatus("Event ready");
    }
  }

  async function createOfferForListener(listenerId: string) {
    const stream = streamRef.current;
    const socket = socketRef.current;

    if (!stream || !socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    destroyPeer(listenerId);

    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    peerConnectionsRef.current.set(listenerId, peer);

    for (const track of stream.getAudioTracks()) {
      peer.addTrack(track, stream);
    }

    peer.onicecandidate = (event) => {
      if (!event.candidate) {
        return;
      }

      socket.send(
        JSON.stringify({
          type: "signal:ice-candidate",
          listenerId,
          candidate: event.candidate.toJSON(),
          source: "organizer",
        }),
      );
    };

    peer.onconnectionstatechange = () => {
      const nextState = peer.connectionState;
      if (nextState === "connected") {
        setStatus("Live audio streaming");
      }

      if (nextState === "failed" || nextState === "closed") {
        destroyPeer(listenerId);
      }
    };

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);

    socket.send(
      JSON.stringify({
        type: "signal:offer",
        listenerId,
        sdp: offer,
      }),
    );
  }

  return (
    <main className="shell">
      <section className="panel wide-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Organizer Console</p>
            <h1>Run a SilentLink event from your laptop and onboard listeners by QR.</h1>
          </div>
          <div className="status-pill">{status}</div>
        </div>

        <div className="organizer-grid">
          <div className="control-stack">
            <label className="field">
              <span>Event name</span>
              <input
                value={eventName}
                onChange={(event) => setEventName(event.target.value)}
                placeholder="Sunset Silent Session"
                disabled={isEventReady}
              />
            </label>

            <label className="field">
              <span>Channel name</span>
              <input
                value={channelName}
                onChange={(event) => setChannelName(event.target.value)}
                placeholder="Main Channel"
                disabled={isEventReady}
              />
            </label>

            <div className="action-row">
              <button
                type="button"
                className="secondary-button"
                onClick={createEventRecord}
                disabled={isEventReady || !eventName.trim() || !channelName.trim()}
              >
                {isEventReady ? "Event created" : "Create event"}
              </button>
            </div>

            <label className="field">
              <span>Audio input</span>
              <select
                value={selectedDeviceId}
                onChange={(event) => setSelectedDeviceId(event.target.value)}
                disabled={!isEventReady}
              >
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="action-row">
              <button
                type="button"
                className="primary-button"
                onClick={startBroadcast}
                disabled={isStarting || devices.length === 0 || !isEventReady}
              >
                {isStarting ? "Starting..." : isBroadcasting ? "Restart stream" : "Start live stream"}
              </button>
              <button type="button" className="secondary-button" onClick={stopBroadcast}>
                Stop stream
              </button>
              <button type="button" className="secondary-button" onClick={loadDevices}>
                Refresh inputs
              </button>
            </div>

            <div className="level-meter-card">
              <div className="meter-labels">
                <strong>Input level</strong>
                <span>{Math.round(level * 100)}%</span>
              </div>
              <div className="meter-track">
                <div className="meter-fill" style={{ width: `${Math.max(6, level * 100)}%` }} />
              </div>
            </div>

            <div className="card-note">
              <strong>Event ID</strong>
              <span>{eventId || "Create the event to generate a join code."}</span>
            </div>

            {listenerUrl ? (
              <div className="card-note">
                <strong>Listener URL</strong>
                <span className="mono">{listenerUrl}</span>
              </div>
            ) : null}

            <div className="card-note">
              <strong>Connected listeners</strong>
              <span>{listenerCount}</span>
            </div>

            {error ? <p className="error-text">{error}</p> : null}
          </div>

          <div className="qr-panel">
            {qrCodeUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrCodeUrl} alt="QR code for listener session" className="qr-image" />
            ) : (
              <div className="qr-placeholder">Create an event to generate the listener QR code.</div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
