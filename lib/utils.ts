export function createSessionId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export async function safeJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message =
      typeof payload?.error === "string" ? payload.error : "Request failed";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}
