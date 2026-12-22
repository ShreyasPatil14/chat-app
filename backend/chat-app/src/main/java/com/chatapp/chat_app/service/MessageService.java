package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.*;
import com.chatapp.chat_app.model.*;
import com.chatapp.chat_app.repository.ChatMemberRepository;
import com.chatapp.chat_app.repository.ChatRepository;
import com.chatapp.chat_app.repository.MessageRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.chatapp.chat_app.model.MessageType;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class MessageService {
    private final MessageRepository messageRepository;
    private final ChatMemberRepository chatMemberRepository;
    private final ChatRepository chatRepository;
    private final BlockService blockService;
    private final SimpMessagingTemplate messagingTemplate;
    private final ChatService chatService;

    private void checkPairNotBlocked(Long senderId, Long otherId) {
        BlockService.Status status = blockService.statusBetween(senderId, otherId);
        if (status == BlockService.Status.BLOCKED_BY_ME) {
            throw new IllegalArgumentException("Unblock this user to send messages");
        }
        if (status == BlockService.Status.BLOCKED_ME) {
            throw new IllegalArgumentException("Message could not be sent");
        }
    }

    private void checkNotBlocked(User sender, Long chatId) {
        for (ChatMember member : chatMemberRepository.findByChatId(chatId)) {
            Long otherId = member.getUser().getId();
            if (otherId.equals(sender.getId())) continue;
            checkPairNotBlocked(sender.getId(), otherId);
        }
    }

    private Chat resolveChat(User sender, SendMessageRequest request) {
        boolean hasChat = request.getChatId() != null;
        boolean hasRecipient = request.getRecipientId() != null;
        if (hasChat == hasRecipient) {
            throw new IllegalArgumentException("Provide either chatId or recipientId");
        }

        if (hasChat) {
            Long chatId = request.getChatId();
            if (!chatMemberRepository.existsByChatIdAndUserIdAndActiveTrue(chatId, sender.getId())) {
                throw new IllegalArgumentException("You are not a member of this chat");
            }
            Chat chat = chatRepository.findById(chatId)
                    .orElseThrow(() -> new IllegalArgumentException("Chat not found"));
            if (chat.getType() == ChatType.DIRECT) {
                checkNotBlocked(sender, chatId);
            }
            return chat;
        }

        Long recipientId = request.getRecipientId();
        checkPairNotBlocked(sender.getId(), recipientId); // before anything is created
        Long chatId = chatService.getOrCreateDirectChat(sender, recipientId).getId();
        return chatRepository.findById(chatId)
                .orElseThrow(() -> new IllegalArgumentException("Chat not found"));
    }

    // a reply may only point to a text message of this chat that the sender can see
    private void checkReplyTarget(User sender, Long chatId, Long replyToId) {
        if (replyToId == null) return;

        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, sender.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        if (replyToId <= member.visibleAfterId() || replyToId >= member.visibleBeforeId()) {
            throw new IllegalArgumentException("You cannot reply to this message");
        }

        // not found means it was deleted just now: still send, the quote will show as deleted
        messageRepository.findById(replyToId).ifPresent(original -> {
            if (!original.getChat().getId().equals(chatId) || original.getType() != MessageType.TEXT) {
                throw new IllegalArgumentException("You cannot reply to this message");
            }
        });
    }

    // get messages for chat:
    @Transactional(readOnly = true)
    public List<MessageResponse> getMessages(User currentUser, Long chatId, Long before, int limit) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        Long cleared = member.getClearedUpToMessageId();

        int size = Math.max(1, Math.min(limit, 50));
        Pageable pageable = PageRequest.of(0, size);

        long top = before == null ? member.visibleBeforeId() : Math.min(before, member.visibleBeforeId());
        List<Message> messages = messageRepository
                .findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdDesc(chatId, member.visibleAfterId(), top, pageable);

        return messages.stream()
                .map(MessageResponse::from)
                .toList();
    }

    // messages after a given id, oldest first (used after jumping to an old message)
    @Transactional(readOnly = true)
    public List<MessageResponse> getNewerMessages(User currentUser, Long chatId, Long after, int limit) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));

        long from = Math.max(after, member.visibleAfterId());
        int size = Math.max(1, Math.min(limit, 50));
        return messageRepository
                .findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdAsc(
                        chatId, from, member.visibleBeforeId(), PageRequest.of(0, size))
                .stream()
                .map(MessageResponse::from)
                .toList();
    }

    // one message for a reply quote; empty if deleted or not visible to this user
    @Transactional(readOnly = true)
    public Optional<MessageResponse> getMessage(User currentUser, Long chatId, Long messageId) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        if (messageId <= member.visibleAfterId() || messageId >= member.visibleBeforeId()) {
            return Optional.empty();
        }
        return messageRepository.findById(messageId)
                .filter(m -> m.getChat().getId().equals(chatId))
                .map(MessageResponse::from);
    }

    // where unread starts for this user: only other people's text messages count
    @Transactional(readOnly = true)
    public UnreadAnchorResponse getUnreadAnchor(User currentUser, Long chatId) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        if (!member.isActive()) return new UnreadAnchorResponse(null, 0);

        long read = member.getLastReadMessageId() != null ? member.getLastReadMessageId() : 0L;
        long after = Math.max(read, member.visibleAfterId());

        Long firstUnreadId = messageRepository
                .findFirstByChatIdAndIdGreaterThanAndSenderIdNotAndTypeOrderByIdAsc(
                        chatId, after, currentUser.getId(), MessageType.TEXT)
                .map(Message::getId)
                .orElse(null);
        if (firstUnreadId == null) return new UnreadAnchorResponse(null, 0);

        long count = messageRepository.countByChatIdAndIdGreaterThanAndSenderIdNotAndType(
                chatId, after, currentUser.getId(), MessageType.TEXT);
        return new UnreadAnchorResponse(firstUnreadId, count);
    }

    // get new messages (undelivered) for a user:
    @Transactional(readOnly = true)
    public List<MessageResponse> syncMessages(User user) {
        List<ChatMember> memberships = chatMemberRepository.findByUserIdWithChat(user.getId());
        Set<Long> chatsWithMissed = new HashSet<>(messageRepository.findChatIdsWithMissed(user.getId()));

        List<MessageResponse> result = new ArrayList<>();

        for (ChatMember membership : memberships) {
            Long chatId = membership.getChat().getId();
            if (!chatsWithMissed.contains(chatId)) continue; // nothing new in this chat
            long delivered = membership.getLastDeliveredMessageId() != null
                    ? membership.getLastDeliveredMessageId()
                    : 0L;
            Long afterId = Math.max(delivered, membership.getClearedUpToMessageId());

            List<Message> missed = messageRepository
                    .findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdAsc(
                            chatId, afterId, membership.visibleBeforeId(), PageRequest.of(0, 200));

            for (Message m : missed) {
                result.add(MessageResponse.from(m));
            }
        }

        return result;
    }

    // save message:
    @Transactional
    public MessageResponse saveMessage(User sender, SendMessageRequest request) {
        Chat chat = resolveChat(sender, request);
        checkReplyTarget(sender, chat.getId(), request.getReplyToId());
        Message message = new Message();
        message.setChat(chat);
        message.setSender(sender);
        message.setContent(request.getContent().trim());
        String clientId = request.getClientId();
        message.setClientId(clientId == null || clientId.isBlank() ? null : clientId.trim());
        message.setReplyToId(request.getReplyToId());

        Message response = messageRepository.save(message);
        List<ChatMember> toRestore = chatMemberRepository.findByChatId(chat.getId()).stream()
                .filter(ChatMember::isDeleted)
                .toList();
        toRestore.forEach(m -> m.setDeleted(false));
        chatMemberRepository.saveAll(toRestore);

        return MessageResponse.from(response);
    }

    @Transactional(readOnly = true)
    public Optional<MessageResponse> findByClientId(User sender, String clientId) {
        if (clientId == null || clientId.isBlank()) return Optional.empty();
        return messageRepository.findBySenderIdAndClientId(sender.getId(), clientId.trim())
                .map(MessageResponse::from);
    }

    @Transactional
    public ReceiptEvent markDelivered(User user, ReceiptRequest request) {
        Optional<ChatMember> member = chatMemberRepository.findByChatIdAndUserId(request.getChatId(), user.getId());
        if (member.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        ChatMember m = member.get();
        if (!m.isActive()) return null; // inactive members' receipts are ignored
        if (m.getLastDeliveredMessageId() != null && m.getLastDeliveredMessageId() >= request.getMessageId()) {
            return null; // nothing moved
        }
        m.setLastDeliveredMessageId(request.getMessageId());
        chatMemberRepository.save(m);
        return toReceiptEvent(m);
    }

    @Transactional
    public ReceiptEvent markRead(User user, ReceiptRequest request) {
        Optional<ChatMember> member = chatMemberRepository.findByChatIdAndUserId(request.getChatId(), user.getId());
        if (member.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        ChatMember m = member.get();
        if (!m.isActive()) return null; // inactive members' receipts are ignored
        boolean changed = false;
        if (m.getLastReadMessageId() == null || m.getLastReadMessageId() < request.getMessageId()) {
            m.setLastReadMessageId(request.getMessageId());
            changed = true;
        }
        if (m.getLastDeliveredMessageId() == null || m.getLastDeliveredMessageId() < request.getMessageId()) {
            m.setLastDeliveredMessageId(request.getMessageId());
            changed = true;
        }
        if (!changed) return null;
        chatMemberRepository.save(m);
        return toReceiptEvent(m);
    }

    private ReceiptEvent toReceiptEvent(ChatMember m) {
        return ReceiptEvent.of(m);
    }

    // delete own text messages for everyone:
    @Transactional
    public void deleteMessages(User user, Long chatId, List<Long> messageIds) {
        if (!chatMemberRepository.existsByChatIdAndUserIdAndActiveTrue(chatId, user.getId())) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        List<Message> messages = messageRepository.findAllById(new HashSet<>(messageIds));

        for (Message m : messages) {
            if (!m.getChat().getId().equals(chatId)) {
                throw new IllegalArgumentException("Invalid request");
            }
            if (!m.getSender().getId().equals(user.getId())) {
                throw new IllegalArgumentException("You can delete only your own messages");
            }
            if (m.getType() != MessageType.TEXT) {
                throw new IllegalArgumentException("Only text messages can be deleted");
            }
        }

        // already deleted (for example from another device): nothing left to do
        if (messages.isEmpty()) return;

        List<Long> deletedIds = messages.stream().map(Message::getId).toList();
        List<Long> receivers = chatMemberRepository.findByChatIdAndActiveTrue(chatId).stream()
                .map(m -> m.getUser().getId())
                .toList();

        messageRepository.deleteAll(messages);

        // tell the members only after the delete is committed
        sendAfterCommit(receivers, "/queue/message-deleted", new MessageDeletedResponse(chatId, deletedIds));
    }

    // edit own text message within 2 minutes of sending:
    @Transactional
    public MessageResponse editMessage(User user, EditMessageRequest request) {
        Long chatId = request.getChatId();
        if (!chatMemberRepository.existsByChatIdAndUserIdAndActiveTrue(chatId, user.getId())) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        Message message = messageRepository.findById(request.getMessageId())
                .filter(m -> m.getChat().getId().equals(chatId))
                .orElseThrow(() -> new IllegalArgumentException("Message no longer exists"));
        if (!message.getSender().getId().equals(user.getId()) || message.getType() != MessageType.TEXT) {
            throw new IllegalArgumentException("You can edit only your own messages");
        }
        if (message.getCreatedAt().isBefore(Instant.now().minus(Duration.ofMinutes(2)))) {
            throw new IllegalArgumentException("Messages can be edited only within 2 minutes");
        }
        if (message.getChat().getType() == ChatType.DIRECT) {
            checkNotBlocked(user, chatId);
        }

        String content = request.getContent().trim();
        if (content.equals(message.getContent())) return MessageResponse.from(message); // nothing changed

        message.setContent(content);
        message.setEditedAt(Instant.now());
        MessageResponse response = MessageResponse.from(messageRepository.save(message));

        List<Long> receivers = chatMemberRepository.findByChatIdAndActiveTrue(chatId).stream()
                .map(m -> m.getUser().getId())
                .toList();
        sendAfterCommit(receivers, "/queue/message-edited", response);
        return response;
    }

    private void sendAfterCommit(List<Long> receivers, String destination, Object event) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                for (Long userId : receivers) {
                    messagingTemplate.convertAndSendToUser(userId.toString(), destination, event);
                }
            }
        });
    }
}
