# SilentLink MVP

SilentLink is a web-based silent party prototype where an organizer streams live audio from a laptop or audio interface, and guests join on their phones through a QR code and listen in their own headphones.

## Stack

- Next.js 15
- React 19
- TypeScript
- Native WebRTC for audio transport
- Native WebSocket signaling via a custom Node server

## Supported Node version

- Node.js 20 or newer

## What this MVP includes

- `/organizer`
- Create an event with event name and channel name
- Select an audio input device
- Audio level meter
- Start and stop a live stream
- QR code for the listener URL
- Connected listener count
- `/listen/[eventId]`
- Mobile-first join page
- Event and channel display
- Large Join/Play button
- Reconnect path when the peer connection or signaling drops
- Status states for `connecting`, `live`, `reconnecting`, and `error`

## Local run

### Requirements

- Node.js 20 or newer

### Install

```bash
npm install
```

### Development

```bash
npm run dev
```

The app runs through a custom server so Next.js and the WebSocket signaling endpoint share the same port.

Open:

- `http://localhost:3000/organizer`

### Production build

```bash
npm run build
npm run start
```

## Put it online

### Recommended host: Render

This MVP uses a custom Node server and native WebSockets, so Render is a better fit than Vercel for this version.

The repo includes `render.yaml`, so you can deploy it as a Render Blueprint.

### Deploy steps

1. Push this project to a GitHub repository.
2. Create a Render account and connect your GitHub account.
3. In Render, choose `New +` then `Blueprint`.
4. Select your repository.
5. Confirm the detected web service from `render.yaml`.
6. Deploy.
7. After the deploy finishes, open the public Render URL.
8. Visit `/organizer` on a laptop.
9. Create an event and scan the QR code from a phone on mobile data or the same Wi‑Fi network.

### Important notes for live testing

- The organizer page needs HTTPS to access the microphone in normal browsers. A Render URL provides HTTPS.
- Event state is in-memory, so restarting the service clears active events.
- For your first real test, use one laptop and one phone before trying multiple listeners.

## How the MVP works

1. The organizer creates one event and one channel.
2. The organizer opens a WebSocket connection to `/ws`.
3. A listener joins `/listen/[eventId]` from the QR code and opens its own WebSocket connection.
4. The signaling server tells the organizer a listener is ready.
5. The organizer creates a dedicated `RTCPeerConnection` for that listener and sends an SDP offer.
6. The listener answers and both sides exchange ICE candidates over WebSocket.
7. Audio travels directly over WebRTC from the organizer laptop to each listener phone.

## Constraints and notes

- This MVP is intentionally in-memory.
- There is no login, payments, or persistent database.
- It is designed for one event and one channel at a time.
- The one-to-many model is implemented as one peer connection per listener.
- The `30-50 listeners` target is a product goal for MVP sizing, not a guaranteed load-tested ceiling yet.

## Architecture notes

Detailed notes live in `docs/architecture.md`.

## Manual testing

The device checklist lives in `docs/manual-test-checklist.md`.
