package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.MessageResponse;
import com.chatapp.chat_app.model.*;
import com.chatapp.chat_app.repository.ChatMemberRepository;
import com.chatapp.chat_app.repository.MessageRepository;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class SystemMessageService {
    private final MessageRepository messageRepository;
    private final ChatMemberRepository chatMemberRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;
    private final PresenceService presenceService;
    private final PushNotificationService pushNotificationService;

    public void send(Chat chat, User actor, String event) {
        save(chat, actor, Map.of("event", event));
    }

    public void sendNameChanged(Chat chat, User actor) {
        save(chat, actor, Map.of("event", "NAME_CHANGED", "name", chat.getName()));
    }

    public void sendForTarget(Chat chat, User actor, String event, User target) {
        MessageResponse response = save(chat, actor, targetData(event, target));

        if (actor.getId().equals(target.getId())) return;

        String text = switch (event) {
            case "MEMBER_ADDED" -> actor.getUsername() + " added you";
            case "MEMBER_REMOVED" -> actor.getUsername() + " removed you";
            case "ADMIN_ADDED" -> actor.getUsername() + " made you an admin";
            case "ADMIN_REMOVED" -> actor.getUsername() + " removed you as admin";
            default -> null;
        };
        // added and removed notify even if the group is muted
        boolean ignoreMute = event.equals("MEMBER_ADDED") || event.equals("MEMBER_REMOVED");
        notifyUser(chat, target, text, response.getId(), ignoreMute);
    }

    public void sendAutoPromoted(Chat chat, User actor, User target) {
        MessageResponse response = save(chat, actor, targetData("ADMIN_ADDED", target));
        notifyUser(chat, target, "You are now an admin", response.getId(), false);
    }

    private Map<String, Object> targetData(String event, User target) {
        return Map.of("event", event,
                "targetId", target.getId(), "targetName", target.getUsername());
    }

    private void notifyUser(Chat chat, User target, String text, Long messageId, boolean ignoreMute) {
        if (text == null || presenceService.isOnline(target.getId())) return;

        boolean muted = chatMemberRepository.findByChatIdAndUserId(chat.getId(), target.getId())
                .map(ChatMember::isMuted)
                .orElse(false);
        if (muted && !ignoreMute) return;

        pushNotificationService.sendMessagePush(
                target.getId(), chat.getName(), text, chat.getId(), messageId);
    }

    private MessageResponse save(Chat chat, User actor, Map<String, Object> data) {
        Message message = new Message();
        message.setChat(chat);
        message.setSender(actor);
        message.setType(MessageType.SYSTEM);
        message.setContent(objectMapper.valueToTree(new HashMap<>(data)).toString());

        MessageResponse response = MessageResponse.from(messageRepository.save(message));
        for (ChatMember member : chatMemberRepository.findByChatId(chat.getId())) {
            messagingTemplate.convertAndSendToUser(
                    member.getUser().getId().toString(), "/queue/messages", response);
        }
        return response;
    }
}