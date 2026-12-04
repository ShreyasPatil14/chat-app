package com.chatapp.chat_app.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class ChatDetailsResponse {
    private Long id;
    private String name;
    private String description;
}