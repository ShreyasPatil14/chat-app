import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useSocket } from "./useSocket";
import { useAuth } from "./useAuth";
import { getMyChats } from "../api/chats";
import type { Message } from "../types/message";
import { formatSystemMessage } from "../utils/chat";

export function useMessageAlerts() {
  const { client, connected } = useSocket();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const pathRef = useRef(pathname);
  const [alert, setAlert] = useState<Message | null>(null);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!client || !connected || !user) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;

    const sub = client.subscribe("/user/queue/messages", (frame) => {
      const msg: Message = JSON.parse(frame.body);
      if (msg.senderId === user.userId) return;

      const path = pathRef.current;
      if (path === "/") return;
      if (
        path === `/chats/${msg.chatId}` ||
        path.startsWith(`/chats/${msg.chatId}/`)
      )
        return;

      getMyChats()
        .then((chats) => {
          if (!active) return;
          const chat = chats.find((c) => c.id === msg.chatId);
          // this draft is about to switch to the real chat, so no pop-up
          if (path === `/new-chat/${msg.senderId}` && chat?.type === "DIRECT")
            return;
          let next = msg;

          if (msg.type === "SYSTEM") {
            const data = JSON.parse(msg.content);
            const mentionsMe =
              data.targetId === user.userId ||
              data.targets?.some((t: { id: number }) => t.id === user.userId);
            if (!mentionsMe) return;
            const addedOrRemoved =
              data.event === "MEMBER_ADDED" ||
              data.event === "MEMBER_REMOVED" ||
              data.event === "MEMBERS_ADDED";
            if (chat?.muted && !addedOrRemoved) return;
            next = {
              ...msg,
              senderUsername: chat?.name ?? data.chatName ?? "Group",
              content: formatSystemMessage(
                msg.content,
                msg.senderUsername,
                user.username,
              ),
            };
          } else if (chat?.muted) {
            return;
          }

          setAlert(next);
          clearTimeout(timer);
          timer = setTimeout(() => setAlert(null), 4000);
        })
        .catch(() => {});
    });

    return () => {
      active = false;
      sub.unsubscribe();
      clearTimeout(timer);
    };
  }, [client, connected, user]);

  return { alert, dismiss: () => setAlert(null) };
}
