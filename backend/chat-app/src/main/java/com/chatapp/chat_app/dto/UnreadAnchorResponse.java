package com.chatapp.chat_app.dto;

import lombok.*;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class UnreadAnchorResponse {
    private Long firstUnreadId; // null when nothing is unread
    private long unreadCount;
}