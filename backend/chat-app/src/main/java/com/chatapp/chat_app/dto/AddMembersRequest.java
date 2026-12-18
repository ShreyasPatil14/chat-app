package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.*;

import java.util.List;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class AddMembersRequest {
    @NotEmpty
    @Size(max = 10, message = "You can add up to 10 members at a time")
    private List<Long> userIds;
}