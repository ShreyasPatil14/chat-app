package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
public class DeleteMessagesRequest {
    @NotNull(message = "Chat is required")
    private Long chatId;

    @NotEmpty(message = "Select at least one message")
    @Size(max = 100, message = "You can delete up to 100 messages at once")
    private List<Long> messageIds;
}