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

import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class SystemMessageService {
    private final MessageRepository messageRepository;
    private final ChatMemberRepository chatMemberRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;
    private final PresenceService presenceService;
    private final PushNotificationService pushNotificationService;

    public MessageResponse send(Chat chat, User actor, String event) {
        return save(chat, actor, Map.of("event", event));
    }

    public void sendNameChanged(Chat chat, User actor) {
        save(chat, actor, Map.of("event", "NAME_CHANGED", "name", chat.getName()));
    }

    public void sendGroupCreated(Chat chat, User actor, List<User> members) {
        MessageResponse response = save(chat, actor, Map.of("event", "GROUP_CREATED", "chatName", chat.getName()));
        // offline members get a push; the creator already knows
        for (User member : members) {
            notifyUser(chat, member, actor.getUsername() + " added you", response.getId(), true);
        }
    }

    public MessageResponse sendForTarget(Chat chat, User actor, String event, User target) {
        MessageResponse response = save(chat, actor, targetData(chat, event, target));

        if (actor.getId().equals(target.getId())) return response;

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
        return response;
    }

    public void sendAutoPromoted(Chat chat, User actor, User target) {
        MessageResponse response = save(chat, actor, targetData(chat, "ADMIN_ADDED", target));
        notifyUser(chat, target, "You are now an admin", response.getId(), false);
    }

    // one line for the whole add action, so it never grows with the number of people
    public void sendMembersAdded(Chat chat, User actor, List<User> targets) {
        List<Map<String, Object>> list = targets.stream()
                .map(t -> Map.<String, Object>of("id", t.getId(), "username", t.getUsername()))
                .toList();
        MessageResponse response = save(chat, actor,
                Map.of("event", "MEMBERS_ADDED", "chatName", chat.getName(), "targets", list));
        // added people get a push even if the group is muted, as before
        for (User target : targets) {
            notifyUser(chat, target, actor.getUsername() + " added you", response.getId(), true);
        }
    }

    private Map<String, Object> targetData(Chat chat, String event, User target) {
        return Map.of("event", event, "chatName", chat.getName(),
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
        return save(chat, actor, data, null);
    }

    private MessageResponse save(Chat chat, User actor, Map<String, Object> data, Long extraUserId) {
        Message message = new Message();
        message.setChat(chat);
        message.setSender(actor);
        message.setType(MessageType.SYSTEM);
        message.setContent(objectMapper.valueToTree(new HashMap<>(data)).toString());

        MessageResponse response = MessageResponse.from(messageRepository.save(message));

        List<Long> receivers = new ArrayList<>(chatMemberRepository.findByChatIdAndActiveTrue(chat.getId()).stream()
                .map(m -> m.getUser().getId())
                .toList());
        if (extraUserId != null) receivers.add(extraUserId);

        // send only after the changes are committed to the database
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                for (Long userId : receivers) {
                    messagingTemplate.convertAndSendToUser(userId.toString(), "/queue/messages", response);
                }
            }
        });

        return response;
    }
}