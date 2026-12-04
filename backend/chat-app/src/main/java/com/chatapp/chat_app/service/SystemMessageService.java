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

    public void send(Chat chat, User actor, String event) {
        save(chat, actor, Map.of("event", event));
    }

    public void sendForTarget(Chat chat, User actor, String event, User target) {
        save(chat, actor, Map.of("event", event,
                "targetId", target.getId(), "targetName", target.getUsername()));
    }

    public void sendNameChanged(Chat chat, User actor) {
        save(chat, actor, Map.of("event", "NAME_CHANGED", "name", chat.getName()));
    }

    private void save(Chat chat, User actor, Map<String, Object> data) {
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
    }
}