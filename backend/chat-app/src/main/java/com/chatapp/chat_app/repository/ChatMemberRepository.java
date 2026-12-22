package com.chatapp.chat_app.repository;

import com.chatapp.chat_app.model.Chat;
import com.chatapp.chat_app.model.ChatMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.Collection;

public interface ChatMemberRepository extends JpaRepository<ChatMember, Long> {
    @Query("""
                SELECT cm1.chat FROM ChatMember cm1
                JOIN ChatMember cm2 ON cm1.chat = cm2.chat
                WHERE cm1.chat.type = com.chatapp.chat_app.model.ChatType.DIRECT
                AND cm1.user.id = :userId1
                AND cm2.user.id = :userId2
            """)
    Optional<Chat> findDirectChat(@Param("userId1") Long userId1, @Param("userId2") Long userId2);

    List<ChatMember> findByUserId(Long userId);

    List<ChatMember> findByChatId(Long chatId);

    // all my memberships with their chat and the chat creator in one query (chat list)
    @Query("""
                SELECT cm FROM ChatMember cm
                JOIN FETCH cm.chat c
                JOIN FETCH c.createdBy
                WHERE cm.user.id = :userId
            """)
    List<ChatMember> findByUserIdWithChat(@Param("userId") Long userId);

    // all members (with their user) of several chats in one query
    @Query("""
                SELECT cm FROM ChatMember cm
                JOIN FETCH cm.user
                WHERE cm.chat.id IN :chatIds
            """)
    List<ChatMember> findByChatIdInWithUser(@Param("chatIds") Collection<Long> chatIds);

    Optional<ChatMember> findByChatIdAndUserId(Long chatId, Long userId);

    boolean existsByChatIdAndUserId(Long chatId, Long userId);

    List<ChatMember> findByChatIdAndActiveTrue(Long chatId);

    boolean existsByChatIdAndUserIdAndActiveTrue(Long chatId, Long userId);

    boolean existsByChatId(Long chatId);

    @Query("""
                SELECT DISTINCT cm2.user.id FROM ChatMember cm1
                JOIN ChatMember cm2 ON cm1.chat = cm2.chat
                WHERE cm1.user.id = :userId AND cm2.user.id <> :userId AND cm1.active = true AND cm2.active = true
            """)
    List<Long> findContactIds(@Param("userId") Long userId);
}

