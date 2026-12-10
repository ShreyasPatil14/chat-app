package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.PresenceResponse;
import com.chatapp.chat_app.model.Block;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.repository.BlockRepository;
import com.chatapp.chat_app.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

@Service
@RequiredArgsConstructor
public class BlockService {
    private final BlockRepository blockRepository;
    private final UserRepository userRepository;
    private final PresenceService presenceService;
    private final SimpMessagingTemplate messagingTemplate;

    public enum Status {NONE, BLOCKED_BY_ME, BLOCKED_ME}

    // the one place that decides who blocked whom
    @Transactional(readOnly = true)
    public Status statusBetween(Long myId, Long otherId) {
        if (blockRepository.existsByBlockerIdAndBlockedId(myId, otherId)) return Status.BLOCKED_BY_ME;
        if (blockRepository.existsByBlockerIdAndBlockedId(otherId, myId)) return Status.BLOCKED_ME;
        return Status.NONE;
    }

    @Transactional(readOnly = true)
    public void assertCanAdd(User adder, User target) {
        Status status = statusBetween(adder.getId(), target.getId());
        if (status == Status.BLOCKED_BY_ME) {
            throw new IllegalArgumentException("Unblock " + target.getUsername() + " to add them");
        }
        if (status == Status.BLOCKED_ME) {
            throw new IllegalArgumentException(target.getUsername() + " could not be added");
        }
    }

    @Transactional(readOnly = true)
    public Set<Long> findBlockedByMeIds(Long myId) {
        return blockRepository.findBlockedIdsByBlocker(myId);
    }

    @Transactional
    public void block(User currentUser, Long userId) {
        if (currentUser.getId().equals(userId)) {
            throw new IllegalArgumentException("Cannot block yourself");
        }

        User target = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (blockRepository.existsByBlockerIdAndBlockedId(currentUser.getId(), userId)) {
            return;
        }

        Block block = new Block();
        block.setBlocker(currentUser);
        block.setBlocked(target);
        blockRepository.save(block);
        sendHidden(currentUser, target);
        sendHidden(target, currentUser);
    }

    @Transactional
    public void unblock(User currentUser, Long userId) {
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        blockRepository.deleteByBlockerIdAndBlockedId(currentUser.getId(), userId);

        // stay hidden if the other user has also blocked me
        if (!blockRepository.existsByBlockerIdAndBlockedId(userId, currentUser.getId())) {
            sendActual(currentUser, target);
            sendActual(target, currentUser);
        }
    }

    private void sendHidden(User to, User about) {
        send(to, new PresenceResponse(about.getId(), false, null));
    }

    private void sendActual(User to, User about) {
        send(to, new PresenceResponse(about.getId(),
                presenceService.isOnline(about.getId()), about.getLastSeen()));
    }

    private void send(User to, PresenceResponse presence) {
        messagingTemplate.convertAndSendToUser(to.getId().toString(), "/queue/presence", presence);
    }
}