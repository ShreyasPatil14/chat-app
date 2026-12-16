package com.chatapp.chat_app.controller;

import com.chatapp.chat_app.dto.MessageResponse;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.service.MessageService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import com.chatapp.chat_app.dto.DeleteMessagesRequest;
import jakarta.validation.Valid;
import java.util.List;
import com.chatapp.chat_app.dto.EditMessageRequest;
import com.chatapp.chat_app.dto.UnreadAnchorResponse;

@RestController
@RequiredArgsConstructor
public class MessageController {
    private final MessageService messageService;

    @GetMapping("/api/chats/{chatId}/messages")
    public ResponseEntity<List<MessageResponse>> getMessages(
            @AuthenticationPrincipal User user,
            @PathVariable Long chatId,
            @RequestParam(required = false) Long before,
            @RequestParam(required = false) Long after,
            @RequestParam(defaultValue = "30") int limit
    ) {
        if (after != null) {
            return ResponseEntity.ok(messageService.getNewerMessages(user, chatId, after, limit));
        }
        return ResponseEntity.ok(messageService.getMessages(user, chatId, before, limit));
    }

    @GetMapping("/api/chats/{chatId}/messages/{messageId}")
    public ResponseEntity<MessageResponse> getMessage(
            @AuthenticationPrincipal User user,
            @PathVariable Long chatId,
            @PathVariable Long messageId
    ) {
        return ResponseEntity.of(messageService.getMessage(user, chatId, messageId));
    }

    @GetMapping("/api/chats/{chatId}/unread-anchor")
    public ResponseEntity<UnreadAnchorResponse> getUnreadAnchor(
            @AuthenticationPrincipal User user,
            @PathVariable Long chatId
    ) {
        return ResponseEntity.ok(messageService.getUnreadAnchor(user, chatId));
    }

    @GetMapping("/api/messages/sync")
    public ResponseEntity<List<MessageResponse>> syncMessages(@AuthenticationPrincipal User user){
        return ResponseEntity.ok(messageService.syncMessages(user));
    }

    @PostMapping("/api/messages/delete")
    public ResponseEntity<Void> deleteMessages(@AuthenticationPrincipal User user,
                                               @Valid @RequestBody DeleteMessagesRequest request) {
        messageService.deleteMessages(user, request.getChatId(), request.getMessageIds());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/messages/edit")
    public ResponseEntity<MessageResponse> editMessage(@AuthenticationPrincipal User user,
                                                       @Valid @RequestBody EditMessageRequest request) {
        return ResponseEntity.ok(messageService.editMessage(user, request));
    }
}
