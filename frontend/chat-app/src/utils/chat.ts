import type { Message } from "../types/message";
import type { Receipt } from "../types/chat";

const COLORS = [
  "bg-red-500",
  "bg-orange-500",
  "bg-amber-500",
  "bg-green-600",
  "bg-teal-500",
  "bg-blue-500",
  "bg-indigo-500",
  "bg-purple-500",
  "bg-pink-500",
];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export function getAvatarColor(name: string): string {
  let hash = 0;
  for (const ch of name) {
    hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function formatChatTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);

  if (date >= startOfToday) {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }
  if (date >= startOfYesterday) return "Yesterday";
  return date.toLocaleDateString();
}

export function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function getDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);

  if (date >= startOfToday) return "Today";
  if (date >= startOfYesterday) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatTyping(names: string[], isGroup: boolean): string {
  if (names.length === 0) return "";
  if (!isGroup) return "typing...";
  if (names.length === 1) return `${names[0]} is typing...`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing...`;
  const others = names.length - 2;
  return `${names[0]}, ${names[1]} and ${others} other${others > 1 ? "s" : ""} are typing...`;
}

export function formatSystemMessage(
  content: string,
  actorName: string,
  myUsername?: string,
): string {
  let data: {
    event: string;
    targetName?: string;
    name?: string;
    targets?: { id: number; username: string }[];
  };
  try {
    data = JSON.parse(content);
  } catch {
    return content;
  }

  const actor = actorName === myUsername ? "You" : actorName;
  const target = data.targetName === myUsername ? "you" : data.targetName;

  switch (data.event) {
    case "GROUP_CREATED":
      return `${actor} created this group`;
    case "NAME_CHANGED":
      return `${actor} changed the group name to "${data.name}"`;
    case "DESCRIPTION_CHANGED":
      return `${actor} changed the group description`;
    case "MEMBER_ADDED":
      return `${actor} added ${target}`;
    case "MEMBERS_ADDED": {
      const names = (data.targets ?? []).map((t) =>
        t.username === myUsername ? "you" : t.username,
      );
      // "you" goes first, then at most 3 names, the rest are counted
      const sorted = [
        ...names.filter((n) => n === "you"),
        ...names.filter((n) => n !== "you"),
      ];
      const shown = sorted.slice(0, 3);
      const others = sorted.length - shown.length;
      let list: string;
      if (others > 0)
        list = `${shown.join(", ")} and ${others} other${others > 1 ? "s" : ""}`;
      else if (shown.length > 1)
        list = `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
      else list = shown[0] ?? "members";
      return `${actor} added ${list}`;
    }
    case "MEMBER_REMOVED":
      return `${actor} removed ${target}`;
    case "MEMBER_LEFT":
      return `${actor} left`;
    case "ADMIN_ADDED":
      return `${actor} made ${target} an admin`;
    case "ADMIN_REMOVED":
      return `${actor} removed ${target} as admin`;
    default:
      return "Group updated";
  }
}

export const senderLabel = (
  m: { senderId: number; senderUsername: string },
  myId?: number,
) => (m.senderId === myId ? "You" : m.senderUsername);

const EDIT_WINDOW_MS = 2 * 60 * 1000;

export const isWithinEditWindow = (createdAt: string) =>
  Date.now() - new Date(createdAt).getTime() < EDIT_WINDOW_MS;

// which of my messages gets a "Seen" or "Delivered" label (message id -> text)
export function receiptLabels(
  messages: Message[],
  receipts: Receipt[],
  myId: number | undefined,
  isGroup: boolean,
): Record<number, string> {
  const labels: Record<number, string> = {};
  const mine = messages.filter((m) => m.type === "TEXT" && m.senderId === myId);
  if (mine.length === 0 || receipts.length === 0) return labels;

  if (isGroup) {
    const last = mine[mine.length - 1];
    const seen = receipts.filter(
      (r) => (r.lastReadMessageId ?? 0) >= last.id,
    ).length;
    if (seen > 0) labels[last.id] = `Seen by ${seen}`;
    return labels;
  }

  const r = receipts[0];
  const lastUpTo = (limit: number | null) =>
    [...mine].reverse().find((m) => m.id <= (limit ?? 0));

  const seen = lastUpTo(r.lastReadMessageId);
  if (seen) labels[seen.id] = "Seen";
  const delivered = lastUpTo(r.lastDeliveredMessageId);
  if (delivered && (!seen || delivered.id > seen.id))
    labels[delivered.id] = "Delivered";
  return labels;
}
