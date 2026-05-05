# SilentLink Architecture Notes

## Overview

SilentLink uses a hybrid model:

- Next.js serves the organizer and listener pages plus lightweight event APIs.
- A custom Node server hosts Next.js and upgrades `/ws` requests into WebSocket signaling connections.
- WebRTC carries the audio stream directly between the organizer laptop and each listener device.

## Why WebSocket signaling

The MVP brief asked for WebSocket signaling, so the polling-based prototype was replaced with a persistent signaling channel. That gives us:

- Faster offer and ICE delivery
- Real-time listener count updates
- Better reconnection handling
- Cleaner organizer-to-many-listeners coordination

## Runtime pieces

### `server.ts`

Owns:

- Next.js HTTP serving
- WebSocket upgrades on `/ws`
- Organizer and listener connection bookkeeping
- Real-time signaling message routing

### `lib/event-store.ts`

Owns:

- Event metadata
- Event id
- Channel name
- Listener count
- Organizer online state

This store is in-memory and process-local by design for the MVP.

### `lib/protocol.ts`

Defines the signaling contract shared by the browser clients and the WebSocket server.

## Signaling flow

### Organizer

1. Creates an event through `POST /api/events`
2. Connects to WebSocket and sends `organizer:hello`
3. Waits for `signal:listener-ready`
4. Creates one `RTCPeerConnection` per listener
5. Sends `signal:offer`
6. Receives `signal:answer`
7. Exchanges `signal:ice-candidate`

### Listener

1. Opens `/listen/[eventId]`
2. Connects to WebSocket and sends `listener:hello`
3. Receives `listener:welcome`
4. Taps Join/Play
5. Requests or receives an offer
6. Creates an answer
7. Exchanges ICE candidates
8. Re-requests an offer if the stream drops

## Audio model

- Organizer capture uses `getUserMedia`
- The selected audio input can be a built-in microphone or USB audio interface
- A Web Audio `AnalyserNode` powers the organizer level meter
- Each listener receives the same source stream through its own peer connection

## Scaling notes

This MVP uses direct one-to-many WebRTC from the organizer device. That keeps setup simple, but it also means outbound bandwidth and CPU load increase with each listener. If SilentLink moves beyond MVP, the natural next step is an SFU instead of organizer-to-every-listener fanout.

## Persistence and deployment notes

Current limitations:

- Event state is lost on server restart
- Horizontal scaling is not supported
- Listener signaling assumes a single Node process

For a next phase, likely upgrades would be:

- Redis-backed event/signaling presence
- SFU media layer
- Monitoring and connection metrics
- Event expiry and cleanup jobs
