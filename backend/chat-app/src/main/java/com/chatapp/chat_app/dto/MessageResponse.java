package com.chatapp.chat_app.dto;

import com.chatapp.chat_app.model.Message;
import com.chatapp.chat_app.model.MessageType;
import lombok.*;
import java.time.Instant;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class MessageResponse {
    private Long id;
    private Long chatId;
    private Long senderId;
    private String senderUsername;
    private String content;
    private Instant createdAt;
    private String clientId;
    private MessageType type;
    private Long replyToId;
    private Instant editedAt;

    public static MessageResponse from(Message m) {
        return new MessageResponse(m.getId(), m.getChat().getId(), m.getSender().getId(),
                m.getSender().getUsername(), m.getContent(), m.getCreatedAt(),
                m.getClientId(), m.getType(), m.getReplyToId(), m.getEditedAt());
    }
}