import { createServer } from "node:http";
import next from "next";
import { WebSocketServer, type WebSocket } from "ws";
import {
  createEvent,
  getEvent,
  setListenerCount,
  setOrganizerOnline,
} from "./lib/event-store";
import {
  parseMessage,
  serializeMessage,
  type ClientMessage,
  type ServerMessage,
} from "./lib/protocol";

type SocketWithState = WebSocket & {
  eventId?: string;
  role?: "organizer" | "listener";
  listenerId?: string;
  isAlive?: boolean;
};

type OrganizerRuntime = {
  socket: SocketWithState;
};

type ListenerRuntime = {
  listenerId: string;
  socket: SocketWithState;
};

type EventRuntime = {
  organizer: OrganizerRuntime | null;
  listeners: Map<string, ListenerRuntime>;
};

declare global {
  var __silentLinkRuntime__: Map<string, EventRuntime> | undefined;
}

function getRuntimeStore() {
  if (!globalThis.__silentLinkRuntime__) {
    globalThis.__silentLinkRuntime__ = new Map<string, EventRuntime>();
  }

  return globalThis.__silentLinkRuntime__;
}

function getEventRuntime(eventId: string) {
  const store = getRuntimeStore();
  let runtime = store.get(eventId);

  if (!runtime) {
    runtime = {
      organizer: null,
      listeners: new Map<string, ListenerRuntime>(),
    };
    store.set(eventId, runtime);
  }

  return runtime;
}

function send(socket: SocketWithState, message: ServerMessage) {
  if (socket.readyState === socket.OPEN) {
    socket.send(serializeMessage(message));
  }
}

function broadcastListenerCount(eventId: string) {
  const runtime = getEventRuntime(eventId);
  const count = runtime.listeners.size;
  setListenerCount(eventId, count);

  if (runtime.organizer) {
    send(runtime.organizer.socket, {
      type: "event:listener-count",
      listenerCount: count,
    });
  }

  for (const listener of runtime.listeners.values()) {
    send(listener.socket, {
      type: "event:listener-count",
      listenerCount: count,
    });
  }
}

function broadcastOrganizerStatus(eventId: string, online: boolean) {
  const runtime = getEventRuntime(eventId);

  for (const listener of runtime.listeners.values()) {
    send(listener.socket, {
      type: "event:organizer-status",
      online,
    });
  }
}

function detachSocket(socket: SocketWithState) {
  const eventId = socket.eventId;
  const role = socket.role;
  const listenerId = socket.listenerId;

  if (!eventId || !role) {
    return;
  }

  const runtime = getEventRuntime(eventId);

  if (role === "organizer") {
    runtime.organizer = null;
    setOrganizerOnline(eventId, false);
    broadcastOrganizerStatus(eventId, false);
    return;
  }

  if (!listenerId) {
    return;
  }

  runtime.listeners.delete(listenerId);
  broadcastListenerCount(eventId);

  if (runtime.organizer) {
    send(runtime.organizer.socket, {
      type: "listener:left",
      listenerId,
      listenerCount: runtime.listeners.size,
    });
  }
}

function handleOrganizerHello(socket: SocketWithState, message: ClientMessage) {
  if (message.type !== "organizer:hello") {
    return;
  }

  const event = getEvent(message.eventId);
  if (!event) {
    send(socket, {
      type: "error",
      message: "Event not found.",
    });
    return;
  }

  const runtime = getEventRuntime(event.id);
  runtime.organizer = { socket };

  socket.eventId = event.id;
  socket.role = "organizer";

  setOrganizerOnline(event.id, true);

  send(socket, {
    type: "organizer:state",
    event: {
      ...event,
      organizerOnline: true,
      listenerCount: runtime.listeners.size,
    },
    activeListenerIds: [...runtime.listeners.keys()],
  });

  broadcastOrganizerStatus(event.id, true);
}

function handleListenerHello(socket: SocketWithState, message: ClientMessage) {
  if (message.type !== "listener:hello") {
    return;
  }

  const event = getEvent(message.eventId);
  if (!event) {
    send(socket, {
      type: "error",
      message: "Event not found.",
    });
    return;
  }

  const runtime = getEventRuntime(event.id);
  const listenerId = crypto.randomUUID().slice(0, 8);

  runtime.listeners.set(listenerId, {
    listenerId,
    socket,
  });

  socket.eventId = event.id;
  socket.role = "listener";
  socket.listenerId = listenerId;

  const updatedEvent = setListenerCount(event.id, runtime.listeners.size) ?? event;

  send(socket, {
    type: "listener:welcome",
    event: updatedEvent,
    listenerId,
  });

  broadcastListenerCount(event.id);

  if (runtime.organizer) {
    send(runtime.organizer.socket, {
      type: "signal:listener-ready",
      listenerId,
    });
  }
}

function handleSignalMessage(socket: SocketWithState, message: ClientMessage) {
  const eventId = socket.eventId;
  const role = socket.role;
  const listenerId = socket.listenerId;

  if (!eventId || !role) {
    return;
  }

  const runtime = getEventRuntime(eventId);

  if (message.type === "listener:request-offer") {
    if (role === "listener" && runtime.organizer && listenerId) {
      send(runtime.organizer.socket, {
        type: "signal:listener-ready",
        listenerId,
      });
    }
    return;
  }

  if (message.type === "signal:offer") {
    const listener = runtime.listeners.get(message.listenerId);
    if (role === "organizer" && listener) {
      send(listener.socket, {
        type: "signal:offer",
        listenerId: message.listenerId,
        sdp: message.sdp,
      });
    }
    return;
  }

  if (message.type === "signal:answer") {
    if (role === "listener" && runtime.organizer) {
      send(runtime.organizer.socket, {
        type: "signal:answer",
        listenerId: message.listenerId,
        sdp: message.sdp,
      });
    }
    return;
  }

  if (message.type === "signal:ice-candidate") {
    if (message.source === "organizer") {
      const listener = runtime.listeners.get(message.listenerId);
      if (listener) {
        send(listener.socket, {
          type: "signal:ice-candidate",
          listenerId: message.listenerId,
          candidate: message.candidate,
          source: "organizer",
        });
      }
      return;
    }

    if (runtime.organizer) {
      send(runtime.organizer.socket, {
        type: "signal:ice-candidate",
        listenerId: message.listenerId,
        candidate: message.candidate,
        source: "listener",
      });
    }
  }
}

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 3000);

const nextApp = next({ dev, hostname, port });
const handle = nextApp.getRequestHandler();

void nextApp.prepare().then(() => {
  const server = createServer((request, response) => {
    void handle(request, response);
  });

  const wss = new WebSocketServer({ noServer: true });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      const tracked = socket as SocketWithState;

      if (tracked.isAlive === false) {
        tracked.terminate();
        continue;
      }

      tracked.isAlive = false;
      tracked.ping();
    }
  }, 30000);

  server.on("upgrade", (request, socket, head) => {
    if (!request.url?.startsWith("/ws")) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  });

  wss.on("connection", (socket) => {
    const tracked = socket as SocketWithState;
    tracked.isAlive = true;

    tracked.on("pong", () => {
      tracked.isAlive = true;
    });

    socket.on("message", (raw) => {
      const message = parseMessage(raw.toString());

      if (!message) {
        send(socket, {
          type: "error",
          message: "Invalid message payload.",
        });
        return;
      }

      if (message.type === "organizer:hello") {
        handleOrganizerHello(socket, message);
        return;
      }

      if (message.type === "listener:hello") {
        handleListenerHello(socket, message);
        return;
      }

      handleSignalMessage(socket, message);
    });

    socket.on("close", () => {
      detachSocket(socket);
    });

    socket.on("error", () => {
      detachSocket(socket);
    });
  });

  server.listen(port, hostname, () => {
    const mode = dev ? "dev" : "prod";
    console.log(`SilentLink ${mode} server running at http://${hostname}:${port}`);
  });

  server.on("close", () => {
    clearInterval(heartbeat);
  });
});
