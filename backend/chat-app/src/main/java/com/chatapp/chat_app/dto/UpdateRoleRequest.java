package com.chatapp.chat_app.dto;

import com.chatapp.chat_app.model.MemberRole;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class UpdateRoleRequest {
    @NotNull(message = "Role is required")
    private MemberRole role;
}