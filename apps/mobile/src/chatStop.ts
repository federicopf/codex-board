import type { JsonValue } from "@codex-board/protocol";
import type { BoardApi } from "./api";

type ThreadPage = Record<string, JsonValue>;
const object = (value: JsonValue | undefined): ThreadPage => value && typeof value === "object" && !Array.isArray(value) ? value as ThreadPage : {};
const string = (value: JsonValue | undefined): string => typeof value === "string" ? value : "";

export function activeTurnId(thread: ThreadPage | null): string | null {
  const activeTurn = object(thread?.activeTurn);
  if (string(activeTurn.status) === "inProgress") return string(activeTurn.id) || null;
  const turns = Array.isArray(thread?.turns) ? thread.turns : [];
  const active = [...turns].reverse().find((turn) => string(object(turn).status) === "inProgress");
  return active ? string(object(active).id) || null : null;
}

export async function interruptCurrentTurn(api: Pick<BoardApi, "thread" | "interrupt">, threadId: string): Promise<string | null> {
  const current = await api.thread(threadId, { limit: 10, unit: "items" });
  const turnId = activeTurnId(current);
  if (turnId) await api.interrupt(threadId, turnId);
  return turnId;
}
