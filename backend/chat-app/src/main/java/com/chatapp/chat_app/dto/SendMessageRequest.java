package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.*;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class SendMessageRequest {
    private Long chatId;
    private Long recipientId;
    @NotBlank
    @Size(max=2000)
    private String content;
    @Size(max = 64)
    private String clientId;
    private Long replyToId; // id of the message being replied to, null for a normal message
}
