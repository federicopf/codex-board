export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export { defaultTurnSettings, TurnSettingsSync, ThreadTurnSettingsSync, type TurnSettingsSnapshot } from "./turnSettings";
export { projectSetupPreview, type CreateProjectInput } from "./projectSetup";

export interface ThreadDto {
  id: string;
  name: string | null;
  preview: string | null;
  cwd: string | null;
  updatedAt: number | null;
  status?: JsonValue;
  forkedFromId?: string | null;
}

export interface BoardConfig {
  categories: string[];
  projects: string[];
  generalChatCwd?: string;
  archivedProjects?: string[];
  projectNames?: Record<string, string>;
  customers?: ProjectCustomer[];
  approvalMode: "auto" | "ask";
  turnSettings: TurnSettings;
  threadTurnSettings?: Record<string, TurnSettings>;
  favoriteThreadIds?: string[];
  revision: number;
}

export interface ProjectCustomer {
  id: string;
  projectCwd: string;
  name: string;
  threadIds: string[];
}

export interface TurnSettings {
  model?: string;
  effort?: string;
  summary?: string;
  serviceTier?: string;
  mode?: "default" | "plan";
}

export interface CodexEvent {
  method: string;
  params: JsonValue;
  requestId?: JsonValue;
}

export interface PairingCredential {
  baseUrl: string;
  token: string;
}

export interface RemoteHealth {
  ok: boolean;
  version: string;
}

export interface QueuedMessage { id: string; text: string; imageUrl?: string; imageUrls?: string[]; }
export interface SendOutcome { queued: boolean; messageId?: string | null; turn?: JsonValue; }
export interface PendingRemoteRequest { requestId: JsonValue; method: string; params: JsonValue; }
export interface CreateThreadInput { cwd: string; category: string; title: string; prompt: string; imageUrls?: string[]; model?: string; }
export interface ForkThreadInput { category: string; title: string; lastTurnId?: string | null; }
export interface AutomationResultDetails {
  id: string;
  name: string;
  result: string;
  noteworthy?: string[];
  status: "completed" | "failed" | "interrupted" | string;
  durationMs: number | null;
}
export interface AutomationRunResult {
  status: "success" | "failed" | "unknown";
  summary: string;
  noteworthy?: string[];
  finishedAt: number;
}
export function automationOutcome(status: string | null | undefined): { label: string; tone: "success" | "failed" | "unknown"; retryable: boolean } {
  if (status === "success") return { label: "Success", tone: "success", retryable: false };
  if (status === "failed" || status === "interrupted") return { label: "Failed", tone: "failed", retryable: true };
  return { label: "Unverified", tone: "unknown", retryable: true };
}
export interface BoardNotification {
  id: string;
  kind: "done" | "attention" | "error" | "automation";
  title: string;
  message: string;
  threadId: string | null;
  createdAt: number;
  read: boolean;
  automation?: AutomationResultDetails | null;
}

export interface AutomationNotificationContext {
  projectKey: string;
  projectLabel: string;
  taskLabel: string;
  customerName?: string;
}

export function automationNotificationContext(
  notification: BoardNotification,
  ownerForThread: (threadId: string) => AutomationNotificationContext | null,
): AutomationNotificationContext {
  if (!notification.threadId) return { projectKey: "__board__", projectLabel: "Board-wide", taskLabel: "Pipeline" };
  return ownerForThread(notification.threadId) || {
    projectKey: "__unknown__", projectLabel: "Unavailable project", taskLabel: "Conversation unavailable",
  };
}

export function automationNotificationScope(context: AutomationNotificationContext): string {
  return [context.projectLabel, context.customerName, context.taskLabel].filter(Boolean).join(" › ");
}

export function groupAutomationNotifications(
  notifications: BoardNotification[],
  ownerForThread: (threadId: string) => AutomationNotificationContext | null,
) {
  const groups = new Map<string, { key: string; label: string; items: { notification: BoardNotification; context: AutomationNotificationContext }[] }>();
  for (const notification of notifications.filter((item) => item.automation).sort((a, b) => b.createdAt - a.createdAt)) {
    const context = automationNotificationContext(notification, ownerForThread);
    const group = groups.get(context.projectKey) || { key: context.projectKey, label: context.projectLabel, items: [] };
    group.items.push({ notification, context });
    groups.set(context.projectKey, group);
  }
  return [...groups.values()].sort((a, b) => b.items[0].notification.createdAt - a.items[0].notification.createdAt);
}

const directiveLabels: Record<string, string> = {
  "git-stage": "Stage changes",
  "git-commit": "Commit changes",
  "git-push": "Push changes",
};

function inlineCode(value: string): string {
  return `\`${value.replace(/`/g, "\\`")}\``;
}

export function formatCodexDirectives(value: string): string {
  return value.replace(/^::([\w-]+)\{([^}]*)\}\\?(?:&#x20;)?\s*$/gm, (_line, name: string, rawAttributes: string) => {
    const attributes = new Map<string, string>();
    for (const match of rawAttributes.matchAll(/([\w-]+)="([^"]*)"/g)) attributes.set(match[1], match[2]);
    const label = directiveLabels[name] || name.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
    const details = [
      attributes.get("cwd") && inlineCode(attributes.get("cwd")!),
      attributes.get("branch") && `branch ${inlineCode(attributes.get("branch")!)}`,
    ].filter(Boolean).join(" · ");
    return `- **${label}**${details ? ` — ${details}` : ""}`;
  });
}

export type AutomationAction =
    | { kind: "recurringMessage"; threadId: string; prompt: string; everyMinutes: number; nextRunAt: number }
    | { kind: "scheduledMessage"; threadId: string; prompt: string; runAt: number }
    | { kind: "calendarMessage"; threadId: string; prompt: string; weekdays: number[]; minuteOfDay: number; timezoneOffsetMinutes: number; nextRunAt: number }
    | { kind: "categoryPipeline"; fromCategory: string; toCategory: string; afterMinutes: number }
    | { kind: "scheduledCategoryPipeline"; fromCategory: string; toCategory: string; runAt: number };
export interface Automation { id: string; name: string; enabled: boolean; action: AutomationAction; lastRunAt: number | null; lastError: string | null; lastResult?: AutomationRunResult | null; runState?: "queued" | "running" | null; }

export interface AutomationOwner { projectKey: string; projectLabel: string; customerId?: string; customerName?: string; }
export interface AutomationGroup { key: string; projectKey: string; projectLabel: string; label: string; automations: Automation[]; }

export function groupAutomationsByOwner(items: Automation[], ownerFor: (threadId: string) => AutomationOwner | null): AutomationGroup[] {
  const groups = new Map<string, AutomationGroup>();
  for (const automation of items) {
    const action = automation.action;
    const pipeline = action.kind === "categoryPipeline" || action.kind === "scheduledCategoryPipeline";
    const owner = pipeline ? null : ownerFor(action.threadId);
    const projectKey = pipeline ? "__board__" : owner?.projectKey || "__unknown__";
    const projectLabel = pipeline ? "Board-wide pipelines" : owner?.projectLabel || "Unavailable project";
    const key = owner?.customerId ? `${projectKey}::customer::${owner.customerId}` : projectKey;
    const label = pipeline ? "Board-wide pipelines" : owner ? owner.customerName ? `${owner.projectLabel} › ${owner.customerName}` : owner.projectLabel : "Unavailable project";
    const group = groups.get(key) || { key, projectKey, projectLabel, label, automations: [] };
    group.automations.push(automation);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.projectKey === "__board__" ? 1 : b.projectKey === "__board__" ? -1
      : a.projectKey === b.projectKey ? (a.key === a.projectKey ? -1 : b.key === b.projectKey ? 1 : a.label.localeCompare(b.label))
      : a.projectLabel.localeCompare(b.projectLabel)
  );
}
export type CreateAutomationInput =
    | { name: string; action: { kind: "recurringMessage"; threadId: string; prompt: string; everyMinutes: number; startInMinutes: number } }
    | { name: string; action: { kind: "scheduledMessage"; threadId: string; prompt: string; runAt: number } }
    | { name: string; action: { kind: "calendarMessage"; threadId: string; prompt: string; weekdays: number[]; minuteOfDay: number; timezoneOffsetMinutes: number } }
    | { name: string; action: { kind: "categoryPipeline"; fromCategory: string; toCategory: string; afterMinutes: number } }
    | { name: string; action: { kind: "scheduledCategoryPipeline"; fromCategory: string; toCategory: string; runAt: number } };

export { automationDateTimeValue, automationEditFields, automationUpdateInput } from "./automationEditing";

export type AutomationIntervalUnit = "minutes" | "hours" | "days";

export function automationIntervalMinutes(value: number, unit: AutomationIntervalUnit): number {
  const multiplier = unit === "days" ? 1_440 : unit === "hours" ? 60 : 1;
  return Math.trunc(value) * multiplier;
}

export function formatAutomationInterval(minutes: number): string {
  if (minutes % 1_440 === 0) {
    const days = minutes / 1_440;
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${minutes} min`;
}

export function categoryFromTitle(name: string | null): string {
  if (!name) return "Uncategorized";
  const separator = name.indexOf(" - ");
  return separator > 0 ? name.slice(0, separator).trim() : "Uncategorized";
}

export function displayTitle(name: string | null, preview: string | null): string {
  if (!name) return preview || "Untitled task";
  const separator = name.indexOf(" - ");
  return separator > 0 ? name.slice(separator + 3).trim() || preview || name : name;
}

export function threadNameWithTitle(name: string | null, preview: string | null, title: string): string {
  const next = title.trim();
  if (!next) throw new Error("Title cannot be empty");
  const category = categoryFromTitle(name || preview);
  if (category === "Uncategorized") {
    if (next.includes(" - ")) throw new Error("Use Move to change the category. An uncategorized title cannot contain ' - '.");
    return next;
  }
  return `${category} - ${next}`;
}

export function parsePairingPayload(value: string): PairingCredential {
  const parsed = value.trim().startsWith("{")
    ? JSON.parse(value) as Partial<PairingCredential>
    : (() => {
        const url = new URL(value);
        return { baseUrl: url.searchParams.get("url"), token: url.searchParams.get("token") };
      })();
  const baseUrl = parsed.baseUrl?.trim().replace(/\/$/, "");
  const token = parsed.token?.trim();
  if (!baseUrl || !/^https?:\/\//.test(baseUrl) || !token) throw new Error("Invalid Codex Board pairing code");
  return { baseUrl, token };
}
export { ChatDraftStore, parseChatDraft } from "./chatDrafts";
export type { ChatDraft, DraftAttachment, DraftSnapshot, DraftStorage } from "./chatDrafts";

export function usageWindows(value: unknown) {
  const record = (input: unknown) => input && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const limits = record(record(value).rateLimits ?? value);
  return (["primary", "secondary"] as const).map((key) => {
    const { usedPercent, resetsAt, windowDurationMins } = record(limits[key]);
    const minutes = typeof windowDurationMins === "number" && windowDurationMins > 0
      ? windowDurationMins : key === "primary" ? 300 : 10080;
    const label = minutes === 10080 ? "Weekly limit"
      : minutes % 60 === 0 ? (minutes / 60) + "-hour limit" : minutes + "-minute limit";
    const remaining = typeof usedPercent === "number" && Number.isFinite(usedPercent)
      ? Math.max(0, Math.min(100, 100 - usedPercent)) : null;
    const reset = typeof resetsAt === "number" && resetsAt > 0
      ? new Date(resetsAt * 1000).toLocaleString() : null;
    return { key, label, remaining, reset };
  });
}
