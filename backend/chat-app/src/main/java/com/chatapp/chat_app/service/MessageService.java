package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.MessageResponse;
import com.chatapp.chat_app.dto.ReceiptRequest;
import com.chatapp.chat_app.dto.SendMessageRequest;
import com.chatapp.chat_app.model.*;
import com.chatapp.chat_app.repository.BlockRepository;
import com.chatapp.chat_app.repository.ChatMemberRepository;
import com.chatapp.chat_app.repository.ChatRepository;
import com.chatapp.chat_app.repository.MessageRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class MessageService {
    private final MessageRepository messageRepository;
    private final ChatMemberRepository chatMemberRepository;
    private final ChatRepository chatRepository;
    private final BlockRepository blockRepository;

    private void checkNotBlocked(User sender, Long chatId) {
        for (ChatMember member : chatMemberRepository.findByChatId(chatId)) {
            Long otherId = member.getUser().getId();
            if (otherId.equals(sender.getId())) continue;

            if (blockRepository.existsByBlockerIdAndBlockedId(sender.getId(), otherId)) {
                throw new IllegalArgumentException("Unblock this user to send messages");
            }
            if (blockRepository.existsByBlockerIdAndBlockedId(otherId, sender.getId())) {
                throw new IllegalArgumentException("Message could not be sent");
            }
        }
    }

    // get messages for chat:
    @Transactional(readOnly = true)
    public List<MessageResponse> getMessages(User currentUser, Long chatId, Long before, int limit) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        Long cleared = member.getClearedUpToMessageId();

        int size = Math.max(1, Math.min(limit, 50));
        Pageable pageable = PageRequest.of(0, size);

        List<Message> messages;
        if (before == null) {
            messages = messageRepository.findByChatIdAndIdGreaterThanOrderByIdDesc(chatId, cleared, pageable);
        } else {
            messages = messageRepository.findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdDesc(chatId, cleared, before, pageable);
        }

        return messages.stream()
                .map(m -> new MessageResponse(
                        m.getId(),
                        m.getChat().getId(),
                        m.getSender().getId(),
                        m.getSender().getUsername(),
                        m.getContent(),
                        m.getCreatedAt()))
                .toList();
    }

    // get new messages (undelivered) for a user:
    @Transactional(readOnly = true)
    public List<MessageResponse> syncMessages(User user) {
        List<ChatMember> memberships = chatMemberRepository.findByUserId(user.getId());

        List<MessageResponse> result = new ArrayList<>();

        for (ChatMember membership : memberships) {
            Long chatId = membership.getChat().getId();
            long delivered = membership.getLastDeliveredMessageId() != null
                    ? membership.getLastDeliveredMessageId()
                    : 0L;
            Long afterId = Math.max(delivered, membership.getClearedUpToMessageId());

            List<Message> missed = messageRepository
                    .findByChatIdAndIdGreaterThanOrderByIdAsc(chatId, afterId, PageRequest.of(0, 200));

            for (Message m : missed) {
                result.add(new MessageResponse(
                        m.getId(),
                        m.getChat().getId(),
                        m.getSender().getId(),
                        m.getSender().getUsername(),
                        m.getContent(),
                        m.getCreatedAt()));
            }
        }

        return result;
    }

    // save message:
    @Transactional
    public MessageResponse saveMessage(User sender, SendMessageRequest request) {
        if (!chatMemberRepository.existsByChatIdAndUserId(request.getChatId(), sender.getId())) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        Optional<Chat> chat = chatRepository.findById(request.getChatId());
        if (chat.isEmpty()) {
            throw new IllegalArgumentException("Chat not found");
        }

        if (chat.get().getType() == ChatType.DIRECT) {
            checkNotBlocked(sender, request.getChatId());
        }

        Message message = new Message();
        message.setChat(chat.get());
        message.setSender(sender);
        message.setContent(request.getContent().trim());
        String clientId = request.getClientId();
        message.setClientId(clientId == null || clientId.isBlank() ? null : clientId.trim());

        Message response = messageRepository.save(message);
        List<ChatMember> toRestore = chatMemberRepository.findByChatId(chat.get().getId()).stream()
                .filter(ChatMember::isDeleted)
                .toList();
        toRestore.forEach(m -> m.setDeleted(false));
        chatMemberRepository.saveAll(toRestore);

        return new MessageResponse(
                response.getId(),
                response.getChat().getId(),
                response.getSender().getId(),
                response.getSender().getUsername(),
                response.getContent(),
                response.getCreatedAt(),
                response.getClientId()
        );
    }

    @Transactional(readOnly = true)
    public Optional<MessageResponse> findByClientId(User sender, String clientId) {
        if (clientId == null || clientId.isBlank()) return Optional.empty();
        return messageRepository.findBySenderIdAndClientId(sender.getId(), clientId.trim())
                .map(m -> new MessageResponse(
                        m.getId(),
                        m.getChat().getId(),
                        m.getSender().getId(),
                        m.getSender().getUsername(),
                        m.getContent(),
                        m.getCreatedAt(),
                        m.getClientId()));
    }

    // mark message delivered:
    @Transactional
    public void markDelivered(User user, ReceiptRequest request) {
        Optional<ChatMember> member = chatMemberRepository.findByChatIdAndUserId(request.getChatId(), user.getId());
        if (member.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        ChatMember m = member.get();
        if (m.getLastDeliveredMessageId() == null || m.getLastDeliveredMessageId() < request.getMessageId()) {
            m.setLastDeliveredMessageId(request.getMessageId());
        }
        chatMemberRepository.save(m);
    }

    // mark message read:
    @Transactional
    public void markRead(User user, ReceiptRequest request) {
        Optional<ChatMember> member = chatMemberRepository.findByChatIdAndUserId(request.getChatId(), user.getId());
        if (member.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        ChatMember m = member.get();
        if (m.getLastReadMessageId() == null || m.getLastReadMessageId() < request.getMessageId()) {
            m.setLastReadMessageId(request.getMessageId());
        }

        if (m.getLastDeliveredMessageId() == null || m.getLastDeliveredMessageId() < request.getMessageId()) {
            m.setLastDeliveredMessageId(request.getMessageId());
        }
        chatMemberRepository.save(m);
    }
}
