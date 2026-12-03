package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotNull;
import lombok.*;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class MuteRequest {
    @NotNull
    private Boolean muted;
}