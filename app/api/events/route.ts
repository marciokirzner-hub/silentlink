import { NextResponse } from "next/server";
import { createEvent } from "../../../lib/event-store";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    name?: string;
    channelName?: string;
  };

  const name = body.name?.trim();
  const channelName = body.channelName?.trim();

  if (!name || !channelName) {
    return NextResponse.json(
      { error: "Event name and channel name are required." },
      { status: 400 },
    );
  }

  const event = createEvent(name, channelName);
  return NextResponse.json({ event });
}
