package com.chatapp.chat_app.websocket;

import com.chatapp.chat_app.dto.*;
import com.chatapp.chat_app.model.ChatMember;
import com.chatapp.chat_app.model.User;
import com.chatapp.chat_app.repository.BlockRepository;
import com.chatapp.chat_app.repository.ChatMemberRepository;
import com.chatapp.chat_app.repository.UserRepository;
import com.chatapp.chat_app.service.MessageService;
import com.chatapp.chat_app.service.PresenceService;
import com.chatapp.chat_app.service.PushNotificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;
import com.chatapp.chat_app.model.Chat;
import com.chatapp.chat_app.model.ChatType;
import com.chatapp.chat_app.repository.ChatRepository;

import java.security.Principal;
import java.util.List;
import java.util.Optional;
import java.util.Set;


@Controller
@RequiredArgsConstructor
public class ChatSocketController {

    private final UserRepository userRepository;
    private final MessageService messageService;
    private final ChatMemberRepository chatMemberRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final PresenceService presenceService;
    private final PushNotificationService pushNotificationService;
    private final ChatRepository chatRepository;
    private final BlockRepository blockRepository;

    private User getUser(Principal principal) {
        return userRepository.findById(Long.valueOf(principal.getName()))
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    @MessageMapping("/chat.send")
    public void sendMessage(@Payload @Valid SendMessageRequest request, Principal principal) {
        User sender = getUser(principal);

        Optional<MessageResponse> existing = messageService.findByClientId(sender, request.getClientId());
        if (existing.isPresent()) {
            messagingTemplate.convertAndSendToUser(
                    sender.getId().toString(), "/queue/messages", existing.get());
            return;
        }

        MessageResponse response = messageService.saveMessage(sender, request);

        List<ChatMember> members = chatMemberRepository.findByChatIdAndActiveTrue(response.getChatId());
        ;

        Chat chat = chatRepository.findById(response.getChatId())
                .orElseThrow(() -> new IllegalArgumentException("Chat not found"));
        boolean isGroup = chat.getType() == ChatType.GROUP;
        String pushTitle = isGroup ? chat.getName() : response.getSenderUsername();
        String pushBody = isGroup
                ? response.getSenderUsername() + ": " + response.getContent()
                : response.getContent();

        for (ChatMember member : members) {
            Long memberId = member.getUser().getId();

            messagingTemplate.convertAndSendToUser(
                    memberId.toString(),
                    "/queue/messages",
                    response);
            if (!memberId.equals(response.getSenderId()) && !presenceService.isOnline(memberId) && !member.isMuted()) {
                pushNotificationService.sendMessagePush(
                        memberId,
                        pushTitle,
                        pushBody,
                        response.getChatId(),
                        response.getId());
            }
        }
    }

    @MessageMapping("/chat.delivered")
    public void delivered(@Payload @Valid ReceiptRequest request, Principal principal) {
        publishReceipt(messageService.markDelivered(getUser(principal), request));
    }

    @MessageMapping("/chat.read")
    public void read(@Payload @Valid ReceiptRequest request, Principal principal) {
        publishReceipt(messageService.markRead(getUser(principal), request));
    }

    // the one place that tells the other members a receipt pointer moved
    // (Go underground will filter here later)
    private void publishReceipt(ReceiptEvent event) {
        if (event == null) return;
        for (ChatMember member : chatMemberRepository.findByChatIdAndActiveTrue(event.getChatId())) {
            Long memberId = member.getUser().getId();
            if (memberId.equals(event.getUserId())) continue;
            messagingTemplate.convertAndSendToUser(memberId.toString(), "/queue/receipts", event);
        }
    }

    @MessageMapping("/chat.typing")
    public void typing(@Payload @Valid TypingRequest request, Principal principal) {
        User sender = getUser(principal);
        List<ChatMember> members = chatMemberRepository.findByChatIdAndActiveTrue(request.getChatId());

        boolean isMember = members.stream()
                .anyMatch(m -> m.getUser().getId().equals(sender.getId()));
        if (!isMember) return;

        boolean isDirect = chatRepository.findById(request.getChatId())
                .map(c -> c.getType() == ChatType.DIRECT)
                .orElse(false);
        Set<Long> hidden = isDirect ? blockRepository.findHiddenUserIds(sender.getId()) : Set.of();

        TypingResponse event = new TypingResponse(request.getChatId(), sender.getId(), sender.getUsername());
        for (ChatMember member : members) {
            Long memberId = member.getUser().getId();
            if (memberId.equals(sender.getId())) continue;
            if (hidden.contains(memberId)) continue;
            messagingTemplate.convertAndSendToUser(memberId.toString(), "/queue/typing", event);
        }
    }

    @MessageExceptionHandler(IllegalArgumentException.class)
    public void handleError(IllegalArgumentException e,
                            @Payload SendMessageRequest request,
                            Principal principal) {
        messagingTemplate.convertAndSendToUser(
                principal.getName(),
                "/queue/errors",
                new SocketErrorResponse(request.getClientId(), e.getMessage()));
    }
}
