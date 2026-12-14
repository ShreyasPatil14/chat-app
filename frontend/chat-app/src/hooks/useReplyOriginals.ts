import { useCallback, useEffect, useRef, useState } from "react";
import { getMessage } from "../api/messages";
import type { Message } from "../types/message";

export function useReplyOriginals(messages: Message[]) {
  const [fetched, setFetched] = useState<Record<number, Message | null>>({});
  const requested = useRef(new Set<number>());

  useEffect(() => {
    const loaded = new Set(messages.map((m) => m.id));
    messages.forEach((m) => {
      const id = m.replyToId;
      if (!id || loaded.has(id) || requested.current.has(id)) return;
      requested.current.add(id);
      getMessage(m.chatId, id)
        .then((original) =>
          setFetched((prev) =>
            id in prev ? prev : { ...prev, [id]: original },
          ),
        )
        .catch(() => requested.current.delete(id));
    });
  }, [messages]);

  const markDeleted = useCallback((ids: number[]) => {
    ids.forEach((id) => requested.current.add(id));
    setFetched((prev) => ({
      ...prev,
      ...Object.fromEntries(ids.map((id) => [id, null])),
    }));
  }, []);

  const markEdited = useCallback((m: Message) => {
    setFetched((prev) => (m.id in prev ? { ...prev, [m.id]: m } : prev));
  }, []);

  // undefined = still loading, null = deleted
  const getOriginal = (id: number) =>
    messages.find((m) => m.id === id) ?? fetched[id];

  return { getOriginal, markDeleted, markEdited };
}
