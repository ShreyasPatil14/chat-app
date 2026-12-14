package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.*;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class EditMessageRequest {
    @NotNull
    private Long chatId;
    @NotNull
    private Long messageId;
    @NotBlank
    @Size(max = 2000)
    private String content;
}