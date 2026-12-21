package com.chatapp.chat_app.controller;

import com.chatapp.chat_app.dto.*;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.service.ChatService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/chats")
@RequiredArgsConstructor
public class ChatController {

    private final ChatService chatService;

    @PostMapping("/group")
    public ResponseEntity<ChatResponse> createGroupChat(@AuthenticationPrincipal User user, @Valid @RequestBody CreateGroupRequest request) {
        return ResponseEntity.ok(chatService.createGroupChat(user, request));
    }

    @GetMapping("/{chatId}/members")
    public ResponseEntity<List<ChatMemberResponse>> getMembers(@AuthenticationPrincipal User user,
                                                               @PathVariable Long chatId) {
        return ResponseEntity.ok(chatService.getMembers(user, chatId));
    }

    @GetMapping("/{chatId}/receipts")
    public ResponseEntity<List<ReceiptEvent>> getReceipts(@AuthenticationPrincipal User user,
                                                          @PathVariable Long chatId) {
        return ResponseEntity.ok(chatService.getReceipts(user, chatId));
    }

    @GetMapping
    public ResponseEntity<List<ChatSummaryResponse>> getMyChats(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(chatService.getMyChats(user));
    }
    
    @PostMapping("/{id}/members/batch")
    public ResponseEntity<AddMembersResponse> addMembers(@AuthenticationPrincipal User user,
                                                         @PathVariable Long id,
                                                         @Valid @RequestBody AddMembersRequest request) {
        return ResponseEntity.ok(chatService.addMembers(user, id, request.getUserIds()));
    }

    @DeleteMapping("/{chatId}/members/{userId}")
    public ResponseEntity<Void> removeMember(@AuthenticationPrincipal User user, @PathVariable Long chatId, @PathVariable Long userId) {
        chatService.removeMember(user, chatId, userId);
        return ResponseEntity.ok().build();
    }

    @DeleteMapping("/{chatId}")
    public ResponseEntity<Void> deleteChat(@AuthenticationPrincipal User user, @PathVariable Long chatId) {
        chatService.deleteChat(user, chatId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{chatId}/mute")
    public ResponseEntity<Void> setMuted(@AuthenticationPrincipal User user,
                                         @PathVariable Long chatId,
                                         @Valid @RequestBody MuteRequest request) {
        chatService.setMuted(user, chatId, request.getMuted());
        return ResponseEntity.ok().build();
    }

    @GetMapping("/{chatId}")
    public ResponseEntity<ChatDetailsResponse> getDetails(@AuthenticationPrincipal User user,
                                                          @PathVariable Long chatId) {
        return ResponseEntity.ok(chatService.getDetails(user, chatId));
    }

    @PutMapping("/{chatId}")
    public ResponseEntity<ChatDetailsResponse> updateGroup(@AuthenticationPrincipal User user,
                                                           @PathVariable Long chatId,
                                                           @Valid @RequestBody UpdateGroupRequest request) {
        return ResponseEntity.ok(chatService.updateGroup(user, chatId, request));
    }

    @PutMapping("/{chatId}/members/{userId}/role")
    public ResponseEntity<Void> updateRole(@AuthenticationPrincipal User user,
                                           @PathVariable Long chatId,
                                           @PathVariable Long userId,
                                           @Valid @RequestBody UpdateRoleRequest request) {
        chatService.updateRole(user, chatId, userId, request.getRole());
        return ResponseEntity.noContent().build();
    }
}
