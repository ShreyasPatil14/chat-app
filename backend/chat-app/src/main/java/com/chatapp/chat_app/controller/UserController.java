package com.chatapp.chat_app.controller;

import com.chatapp.chat_app.dto.UserResponse;
import com.chatapp.chat_app.dto.UserSearchResponse;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.service.BlockService;
import com.chatapp.chat_app.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {
    private final UserService userService;
    private final BlockService blockService;

    @GetMapping("/me")
    public ResponseEntity<UserResponse>  getCurrentUser(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(new UserResponse(user.getId(), user.getUsername()));
    }

    @GetMapping("/search")
    public ResponseEntity<List<UserSearchResponse>> searchUsers(@AuthenticationPrincipal User user,
                                                          @RequestParam String username) {
        return ResponseEntity.ok(userService.searchUsers(user, username));
    }

    @PutMapping("/{userId}/block")
    public ResponseEntity<Void> block(@AuthenticationPrincipal User user, @PathVariable Long userId) {
        blockService.block(user, userId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{userId}/block")
    public ResponseEntity<Void> unblock(@AuthenticationPrincipal User user, @PathVariable Long userId) {
        blockService.unblock(user, userId);
        return ResponseEntity.noContent().build();
    }
}
