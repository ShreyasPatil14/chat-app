package com.chatapp.chat_app.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

@Getter
@AllArgsConstructor
public class MessageDeletedResponse {
    private Long chatId;
    private List<Long> messageIds;
}