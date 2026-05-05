import { ListenerClient } from "../../../components/listener-client";

export default async function ListenPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;

  return <ListenerClient eventId={eventId} />;
}
