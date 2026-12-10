package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.UserSearchResponse;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Set;
import java.util.List;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final BlockService blockService;

    @Transactional(readOnly = true)
    public List<UserSearchResponse> searchUsers(User currentUser, String username) {
        String query = username == null ? "" : username.trim();
        if (query.isEmpty()) {
            return List.of();
        }

        Set<Long> blockedByMe = blockService.findBlockedByMeIds(currentUser.getId());

        return userRepository
                .findByUsernameContainingIgnoreCaseAndIdNot(
                        query,
                        currentUser.getId(),
                        PageRequest.of(0, 20, Sort.by("username")))
                .stream()
                .map(u -> new UserSearchResponse(u.getId(), u.getUsername(), blockedByMe.contains(u.getId())))
                .toList();
    }
}