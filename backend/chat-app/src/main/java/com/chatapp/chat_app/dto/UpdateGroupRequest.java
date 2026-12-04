package com.chatapp.chat_app.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class UpdateGroupRequest {
    @NotBlank(message = "Group name is required")
    @Size(max = 100, message = "Group name is too long")
    private String name;

    @Size(max = 255, message = "Description is too long")
    private String description;
}