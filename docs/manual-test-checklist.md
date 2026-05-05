# SilentLink Manual Test Checklist

## Setup

- Start the app with `npm run dev`
- Open the organizer page on a laptop: `http://localhost:3000/organizer`
- Make sure the laptop has a working microphone or audio interface
- Prepare one iPhone and one Android phone with headphones

## Organizer flow

- Load `/organizer`
- Confirm browser microphone permission prompt appears
- Confirm at least one audio input device is listed
- Change the selected input if an audio interface is connected
- Create an event with a visible event name and channel name
- Confirm an event id appears
- Confirm a QR code appears after event creation
- Start the live stream
- Speak into the mic or send signal from the interface
- Confirm the level meter moves with incoming audio
- Stop the stream
- Start it again and confirm the page recovers cleanly

## iPhone listener flow

- Scan the organizer QR code with iPhone
- Open the listener page
- Confirm event name and channel name are visible
- Confirm the Join/Play button is large and easy to tap
- Plug in headphones
- Tap Join/Play
- Confirm audio arrives
- Lock and unlock the phone once to see whether playback recovers
- Turn Wi‑Fi off and back on briefly
- Confirm status changes toward reconnecting and returns to live

## Android listener flow

- Scan the organizer QR code with Android
- Open the listener page
- Confirm event name and channel name are visible
- Tap Join/Play
- Confirm audio arrives through headphones
- Background and foreground the browser once
- Toggle Wi‑Fi or mobile data briefly
- Confirm reconnect behavior works and audio resumes

## Multi-listener sanity check

- Connect both iPhone and Android at the same time
- Confirm organizer listener count increments correctly
- Disconnect one device
- Confirm organizer listener count decrements correctly
- Reconnect that device
- Confirm count updates again and audio resumes

## Failure handling

- Join with an invalid or expired event id
- Confirm the listener page shows an error state
- Close the organizer tab while listeners are connected
- Confirm listeners move away from live status and attempt to recover
- Reopen the organizer for the same running event only if it is still alive in memory during that process

## Notes to capture manually

- Approximate latency by clapping near the organizer source and listening on each phone
- Any iPhone autoplay prompts
- Any Android browser-specific issues
- CPU or fan behavior on the organizer laptop with multiple listeners
