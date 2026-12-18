package com.chatapp.chat_app.service;

import com.chatapp.chat_app.dto.*;
import com.chatapp.chat_app.model.*;
import com.chatapp.chat_app.repository.*;
import org.springframework.transaction.annotation.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ChatService {
    private final ChatRepository chatRepository;
    private final UserRepository userRepository;
    private final ChatMemberRepository chatMemberRepository;
    private final MessageRepository messageRepository;
    private final PresenceService presenceService;
    private final BlockRepository blockRepository;
    private final SystemMessageService systemMessageService;
    private final BlockService blockService;

    // create or get direct chat:
    @Transactional
    public ChatResponse getOrCreateDirectChat(User currentUser, Long otherUserId) {
        if (currentUser.getId().equals(otherUserId)) {
            throw new IllegalArgumentException("Cannot chat with yourself");
        }

        User otherUser = userRepository.findById(otherUserId).orElseThrow(() -> new IllegalArgumentException("User not found"));

        Optional<Chat> chat = chatMemberRepository.findDirectChat(currentUser.getId(), otherUserId);

        if (chat.isPresent()) {
            chatMemberRepository.findByChatIdAndUserId(chat.get().getId(), currentUser.getId())
                    .filter(ChatMember::isDeleted)
                    .ifPresent(m -> {
                        m.setDeleted(false);
                        chatMemberRepository.save(m);
                    });
            return new ChatResponse(chat.get().getId(), chat.get().getType(), otherUser.getUsername());
        }

        Chat newChat = new Chat();
        newChat.setType(ChatType.DIRECT);
        newChat.setCreatedBy(currentUser);
        newChat.setDirectKey(Chat.directKeyFor(currentUser.getId(), otherUserId));
        try {
            chatRepository.save(newChat);
        } catch (DataIntegrityViolationException e) {
            // the other person's first message created this chat at the same moment
            throw new IllegalArgumentException("Please try again");
        }

        ChatMember member1 = new ChatMember();
        member1.setUser(currentUser);
        member1.setRole(MemberRole.MEMBER);
        member1.setChat(newChat);

        ChatMember member2 = new ChatMember();
        member2.setUser(otherUser);
        member2.setRole(MemberRole.MEMBER);
        member2.setChat(newChat);

        chatMemberRepository.saveAll(List.of(member1, member2));

        return new ChatResponse(newChat.getId(), newChat.getType(), otherUser.getUsername());
    }

    // create group chat:
    @Transactional
    public ChatResponse createGroupChat(User currentUser, CreateGroupRequest request) {
        Set<Long> ids = new HashSet<>(request.getMemberIds());
        ids.remove(currentUser.getId());

        if (ids.isEmpty()) {
            throw new IllegalArgumentException("Add at least one other member");
        }

        List<User> users = userRepository.findAllById(ids);
        if (users.size() != ids.size()) {
            throw new IllegalArgumentException("One or more users not found!");
        }

        users.forEach(u -> blockService.assertCanAdd(currentUser, u));

        // new chat:
        Chat newChat = new Chat();
        newChat.setType(ChatType.GROUP);
        newChat.setName(request.getName());
        newChat.setCreatedBy(currentUser);
        chatRepository.save(newChat);

        List<ChatMember> members = new ArrayList<>();

        // admin:
        ChatMember admin = new ChatMember();
        admin.setChat(newChat);
        admin.setUser(currentUser);
        admin.setRole(MemberRole.ADMIN);
        members.add(admin);

        // other members:
        for (User user : users) {
            ChatMember member = new ChatMember();
            member.setChat(newChat);
            member.setUser(user);
            member.setRole(MemberRole.MEMBER);
            members.add(member);
        }

        // save all members list:
        chatMemberRepository.saveAll(members);
        systemMessageService.sendGroupCreated(newChat, currentUser, users);

        return new ChatResponse(newChat.getId(), newChat.getType(), newChat.getName());
    }

    // get members of a chat:
    @Transactional(readOnly = true)
    public List<ChatMemberResponse> getMembers(User currentUser, Long chatId) {
        if (!chatMemberRepository.existsByChatIdAndUserIdAndActiveTrue(chatId, currentUser.getId())) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        Set<Long> hidden = blockRepository.findHiddenUserIds(currentUser.getId());
        return chatMemberRepository.findByChatIdAndActiveTrue(chatId).stream()
                .map(m -> {
                    User u = m.getUser();
                    boolean isHidden = hidden.contains(u.getId());
                    return new ChatMemberResponse(
                            u.getId(),
                            u.getUsername(),
                            m.getRole().name(),
                            !isHidden && presenceService.isOnline(u.getId()),
                            isHidden ? null : u.getLastSeen());
                })
                .toList();
    }

    // get all chats for a user with online/offline status for direct chats:
    @Transactional(readOnly = true)
    public List<ChatSummaryResponse> getMyChats(User currentUser) {
        List<ChatMember> memberships = chatMemberRepository.findByUserId(currentUser.getId());
        List<ChatSummaryResponse> result = new ArrayList<>();

        Set<Long> hidden = blockRepository.findHiddenUserIds(currentUser.getId());

        for (ChatMember membership : memberships) {
            if (membership.isDeleted()) {
                continue;
            }

            Chat chat = membership.getChat();

            String name;
            Long otherUserId = null;
            boolean online = false;
            boolean blockedByMe = false;
            Instant lastSeen = null;

            if (chat.getType() == ChatType.GROUP) {
                name = chat.getName();
            } else {
                User other = chatMemberRepository.findByChatId(chat.getId()).stream()
                        .map(ChatMember::getUser)
                        .filter(u -> !u.getId().equals(currentUser.getId()))
                        .findFirst()
                        .orElse(null);

                if (other == null) {
                    name = "Unknown";
                } else {
                    name = other.getUsername();
                    otherUserId = other.getId();
                    if (!hidden.contains(other.getId())) {
                        online = presenceService.isOnline(other.getId());
                        lastSeen = other.getLastSeen();
                    }
                    blockedByMe = blockRepository.existsByBlockerIdAndBlockedId(currentUser.getId(), other.getId());
                }
            }

            Long cleared = membership.getClearedUpToMessageId();

            Optional<Message> last = messageRepository
                    .findFirstByChatIdAndIdGreaterThanAndIdLessThanOrderByIdDesc(
                            chat.getId(), membership.visibleAfterId(), membership.visibleBeforeId());
            String lastMessage = last.map(Message::getContent).orElse(null);
            Instant lastMessageAt = last.map(Message::getCreatedAt).orElse(null);
            String lastMessageSender = last.map(m -> m.getSender().getUsername()).orElse(null);
            MessageType lastMessageType = last.map(Message::getType).orElse(null);

            long lastRead = membership.getLastReadMessageId() != null ? membership.getLastReadMessageId() : 0L;
            long unreadCount = !membership.isActive() ? 0 : messageRepository.countByChatIdAndIdGreaterThanAndSenderIdNotAndType(
                    chat.getId(), Math.max(lastRead, cleared), currentUser.getId(), MessageType.TEXT);

            result.add(new ChatSummaryResponse(
                    chat.getId(), chat.getType(), name, otherUserId, online, lastSeen, lastMessage, lastMessageSender, lastMessageAt, unreadCount, membership.isMuted(), blockedByMe, lastMessageType, membership.isActive()));
        }

        return result;
    }

    // add a member in group chat:
    @Transactional
    public void addMember(User currentUser, Long chatId, Long userId) {
        Chat chat = chatRepository.findById(chatId).orElseThrow(() -> new IllegalArgumentException("Chat not found"));

        if (chat.getType().equals(ChatType.DIRECT)) {
            throw new IllegalArgumentException("Members can only be added to group chats");
        }

        Optional<ChatMember> member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .filter(ChatMember::isActive);
        if (member.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        } else if (!member.get().getRole().equals(MemberRole.ADMIN)) {
            throw new IllegalArgumentException("Only admins can add members");
        }

        Optional<ChatMember> existing = chatMemberRepository.findByChatIdAndUserId(chatId, userId);
        if (existing.isPresent() && existing.get().isActive()) {
            throw new IllegalArgumentException("User is already a member");
        }

        User newMember = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
        blockService.assertCanAdd(currentUser, newMember);
        ChatMember memberToAdd = existing.orElseGet(() -> {
            ChatMember m = new ChatMember();
            m.setChat(chat);
            m.setUser(newMember);
            return m;
        });
        memberToAdd.setRole(MemberRole.MEMBER);
        memberToAdd.setActive(true);
        memberToAdd.setLastVisibleMessageId(null);
        chatMemberRepository.save(memberToAdd);

        systemMessageService.sendForTarget(chat, currentUser, "MEMBER_ADDED", newMember);
    }

    // add up to 10 members at once; people who cannot be added are skipped silently
    @Transactional
    public AddMembersResponse addMembers(User currentUser, Long chatId, List<Long> userIds) {
        Chat chat = chatRepository.findById(chatId).orElseThrow(() -> new IllegalArgumentException("Chat not found"));
        if (chat.getType().equals(ChatType.DIRECT)) {
            throw new IllegalArgumentException("Members can only be added to group chats");
        }

        ChatMember caller = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .filter(ChatMember::isActive)
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        if (!caller.getRole().equals(MemberRole.ADMIN)) {
            throw new IllegalArgumentException("Only admins can add members");
        }

        Set<Long> ids = new LinkedHashSet<>(userIds);
        ids.remove(currentUser.getId());
        if (ids.isEmpty()) throw new IllegalArgumentException("Select at least one member");
        if (ids.size() > 10) throw new IllegalArgumentException("You can add up to 10 members at a time");

        List<User> added = new ArrayList<>();
        List<ChatMember> rows = new ArrayList<>();
        int alreadyMembers = 0;

        for (User user : userRepository.findAllById(ids)) {
            Optional<ChatMember> existing = chatMemberRepository.findByChatIdAndUserId(chatId, user.getId());
            if (existing.isPresent() && existing.get().isActive()) {
                alreadyMembers++; // already in the group: not a failure
                continue;
            }

            BlockService.Status status = blockService.statusBetween(currentUser.getId(), user.getId());
            if (status == BlockService.Status.BLOCKED_BY_ME || status == BlockService.Status.BLOCKED_ME) {
                continue; // skipped without telling who blocked whom
            }

            ChatMember row = existing.orElseGet(() -> {
                ChatMember m = new ChatMember();
                m.setChat(chat);
                m.setUser(user);
                return m;
            });
            row.setRole(MemberRole.MEMBER);
            row.setActive(true);
            row.setLastVisibleMessageId(null);
            rows.add(row);
            added.add(user);
        }

        chatMemberRepository.saveAll(rows);
        if (!added.isEmpty()) {
            systemMessageService.sendMembersAdded(chat, currentUser, added);
        }

        int skipped = ids.size() - alreadyMembers - added.size();
        return new AddMembersResponse(added.size(), skipped);
    }

    // remove a member, or leave: the row stays but becomes inactive
    @Transactional
    public void removeMember(User currentUser, Long chatId, Long userId) {
        Chat chat = chatRepository.findById(chatId).orElseThrow(() -> new IllegalArgumentException("Chat not found"));
        if (chat.getType().equals(ChatType.DIRECT)) {
            throw new IllegalArgumentException("Members can only be removed from group chats");
        }

        Optional<ChatMember> caller = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .filter(ChatMember::isActive);
        if (caller.isEmpty()) {
            throw new IllegalArgumentException("You are not a member of this chat");
        }

        Optional<ChatMember> target = chatMemberRepository.findByChatIdAndUserId(chatId, userId)
                .filter(ChatMember::isActive);
        if (target.isEmpty()) {
            throw new IllegalArgumentException("User is not a member of this chat");
        }

        if (!currentUser.getId().equals(userId) && !caller.get().getRole().equals(MemberRole.ADMIN)) {
            throw new IllegalArgumentException("Only admins can remove members");
        }

        User promoted = null;
        if (target.get().getRole() == MemberRole.ADMIN) {
            List<ChatMember> others = chatMemberRepository.findByChatIdAndActiveTrue(chatId).stream()
                    .filter(m -> !m.getId().equals(target.get().getId()))
                    .toList();

            boolean anotherAdminExists = others.stream()
                    .anyMatch(m -> m.getRole() == MemberRole.ADMIN);

            if (!others.isEmpty() && !anotherAdminExists) {
                ChatMember newAdmin = others.stream()
                        .min(Comparator.comparing(ChatMember::getJoinedAt))
                        .get();
                newAdmin.setRole(MemberRole.ADMIN);
                chatMemberRepository.save(newAdmin);
                promoted = newAdmin.getUser();
            }
        }

        User removed = target.get().getUser();

        // save the removal line first, while the person is still active, so they receive it
        MessageResponse line = currentUser.getId().equals(userId)
                ? systemMessageService.send(chat, currentUser, "MEMBER_LEFT")
                : systemMessageService.sendForTarget(chat, currentUser, "MEMBER_REMOVED", removed);

        // then make them inactive: the removal line is the last message they can see
        ChatMember member = target.get();
        member.setActive(false);
        member.setLastVisibleMessageId(line.getId());
        member.setRole(MemberRole.MEMBER); // an inactive row never counts as an admin
        chatMemberRepository.save(member);

        if (promoted != null) {
            systemMessageService.sendAutoPromoted(chat, currentUser, promoted);
        }
    }

    // delete a chat for the current user only:
    @Transactional
    public void deleteChat(User currentUser, Long chatId) {
        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new IllegalArgumentException("Chat not found"));

        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));

        if (chat.getType() == ChatType.GROUP) {
            if (member.isActive()) {
                throw new IllegalArgumentException("Leave the group first to delete it");
            }
            chatMemberRepository.delete(member);
            chatMemberRepository.flush();
            deleteChatIfNoMembers(chat);
            return;
        }

        messageRepository.findFirstByChatIdOrderByIdDesc(chatId)
                .ifPresent(last -> member.setClearedUpToMessageId(last.getId()));
        member.setDeleted(true);
        chatMemberRepository.save(member);
    }

    // when the last member row is gone nobody can open the chat: remove it and its messages
    private void deleteChatIfNoMembers(Chat chat) {
        if (chatMemberRepository.existsByChatId(chat.getId())) return;
        messageRepository.deleteAllByChatId(chat.getId());
        chatRepository.delete(chat);
    }

    // mute or unmute a chat for the current user only:
    @Transactional
    public void setMuted(User currentUser, Long chatId, boolean muted) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        member.setMuted(muted);
        chatMemberRepository.save(member);
    }

    @Transactional(readOnly = true)
    public ChatDetailsResponse getDetails(User currentUser, Long chatId) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        Chat chat = member.getChat();
        return new ChatDetailsResponse(chat.getId(), chat.getName(), chat.getDescription());
    }

    @Transactional
    public ChatDetailsResponse updateGroup(User currentUser, Long chatId, UpdateGroupRequest request) {
        ChatMember member = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .filter(ChatMember::isActive)
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));
        Chat chat = member.getChat();

        if (chat.getType() != ChatType.GROUP) {
            throw new IllegalArgumentException("Only group chats can be edited");
        }
        if (member.getRole() != MemberRole.ADMIN) {
            throw new IllegalArgumentException("Only admins can edit the group");
        }

        String description = request.getDescription() == null ? "" : request.getDescription().trim();
        String name = request.getName().trim();
        String newDescription = description.isEmpty() ? null : description;
        boolean nameChanged = !name.equals(chat.getName());
        boolean descriptionChanged = !Objects.equals(newDescription, chat.getDescription());

        chat.setName(name);
        chat.setDescription(newDescription);
        chatRepository.save(chat);

        if (nameChanged) systemMessageService.sendNameChanged(chat, currentUser);
        if (descriptionChanged) systemMessageService.send(chat, currentUser, "DESCRIPTION_CHANGED");

        return new ChatDetailsResponse(chat.getId(), chat.getName(), chat.getDescription());
    }

    @Transactional
    public void updateRole(User currentUser, Long chatId, Long userId, MemberRole role) {
        ChatMember caller = chatMemberRepository.findByChatIdAndUserId(chatId, currentUser.getId())
                .filter(ChatMember::isActive)
                .orElseThrow(() -> new IllegalArgumentException("You are not a member of this chat"));

        if (caller.getChat().getType() != ChatType.GROUP) {
            throw new IllegalArgumentException("Roles apply only to group chats");
        }
        if (caller.getRole() != MemberRole.ADMIN) {
            throw new IllegalArgumentException("Only admins can change roles");
        }

        ChatMember target = chatMemberRepository.findByChatIdAndUserId(chatId, userId)
                .filter(ChatMember::isActive)
                .orElseThrow(() -> new IllegalArgumentException("User is not a member of this chat"));

        if (target.getRole() == role) {
            return;
        }

        if (role == MemberRole.MEMBER) {
            long admins = chatMemberRepository.findByChatIdAndActiveTrue(chatId).stream()
                    .filter(m -> m.getRole() == MemberRole.ADMIN)
                    .count();
            if (admins <= 1) {
                throw new IllegalArgumentException("Make someone else an admin first");
            }
        }

        target.setRole(role);
        chatMemberRepository.save(target);

        systemMessageService.sendForTarget(target.getChat(), currentUser,
                role == MemberRole.ADMIN ? "ADMIN_ADDED" : "ADMIN_REMOVED", target.getUser());
    }
}
