package com.chatapp.chat_app.dto;

import lombok.*;

@Getter
@AllArgsConstructor
public class AddMembersResponse {
    private int added;
    private int skipped; // no names and no reason, on purpose
}