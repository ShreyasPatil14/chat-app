package com.chatapp.chat_app.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import com.chatapp.chat_app.model.ChatMember;

@Getter
@AllArgsConstructor
public class ReceiptEvent {
    private Long chatId;
    private Long userId;                  // the person whose pointers moved
    private Long lastDeliveredMessageId;
    private Long lastReadMessageId;

    public static ReceiptEvent of(ChatMember m) {
        return new ReceiptEvent(m.getChat().getId(), m.getUser().getId(),
                m.getLastDeliveredMessageId(), m.getLastReadMessageId());
    }
}