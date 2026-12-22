package com.chatapp.chat_app.repository;

import com.chatapp.chat_app.model.Message;
import com.chatapp.chat_app.model.MessageType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MessageRepository extends JpaRepository<Message, Long> {
    Optional<Message> findFirstByChatIdOrderByIdDesc(Long chatId);

    List<Message> findByChatIdOrderByIdDesc(Long chatId, Pageable pageable);

    List<Message> findByChatIdAndIdLessThanOrderByIdDesc(Long chatId, Long id, Pageable pageable);

    List<Message> findByChatIdAndIdGreaterThanOrderByIdAsc(Long chatId, Long id, Pageable pageable);

    long countByChatIdAndIdGreaterThanAndSenderIdNot(Long chatId, Long id, Long senderId);

    Optional<Message> findFirstByChatIdAndIdGreaterThanOrderByIdDesc(Long chatId, Long id);

    List<Message> findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdAsc(Long chatId, Long after, Long before, Pageable pageable);

    Optional<Message> findFirstByChatIdAndIdGreaterThanAndIdLessThanOrderByIdDesc(Long chatId, Long after, Long before);

    // the last visible message of each of my chats, in one query
    // (the same visible range as ChatMember.visibleAfterId / visibleBeforeId; keep both in sync)
    @Query("""
                SELECT m FROM Message m JOIN FETCH m.sender
                WHERE m.id IN (
                    SELECT MAX(m2.id) FROM Message m2, ChatMember cm
                    WHERE cm.user.id = :userId
                      AND cm.deleted = false
                      AND m2.chat = cm.chat
                      AND m2.id > cm.clearedUpToMessageId
                      AND (cm.active = true OR cm.lastVisibleMessageId IS NULL OR m2.id <= cm.lastVisibleMessageId)
                    GROUP BY m2.chat.id
                )
            """)
    List<Message> findLastVisibleMessages(@Param("userId") Long userId);

    // unread count per active chat of mine, in one query
    // (same rule as before: after my last read and my cleared point, other people's TEXT messages only)
    @Query("""
                SELECT cm.chat.id, COUNT(m) FROM ChatMember cm, Message m
                WHERE cm.user.id = :userId
                  AND cm.active = true
                  AND cm.deleted = false
                  AND m.chat = cm.chat
                  AND m.id > cm.clearedUpToMessageId
                  AND m.id > COALESCE(cm.lastReadMessageId, 0)
                  AND m.sender.id <> :userId
                  AND m.type = :type
                GROUP BY cm.chat.id
            """)
    List<Object[]> countUnreadByChat(@Param("userId") Long userId, @Param("type") MessageType type);

    // chats of mine that have messages I have not received yet, in one query
    // (same range as syncMessages: after delivered and cleared, up to the visible end; keep both in sync)
    @Query("""
                SELECT DISTINCT cm.chat.id FROM ChatMember cm, Message m
                WHERE cm.user.id = :userId
                  AND m.chat = cm.chat
                  AND m.id > GREATEST(COALESCE(cm.lastDeliveredMessageId, 0), cm.clearedUpToMessageId)
                  AND (cm.active = true OR cm.lastVisibleMessageId IS NULL OR m.id <= cm.lastVisibleMessageId)
            """)
    List<Long> findChatIdsWithMissed(@Param("userId") Long userId);

    List<Message> findByChatIdAndIdGreaterThanOrderByIdDesc(Long chatId, Long after, Pageable pageable);

    List<Message> findByChatIdAndIdGreaterThanAndIdLessThanOrderByIdDesc(Long chatId, Long after, Long before, Pageable pageable);

    Optional<Message> findBySenderIdAndClientId(Long senderId, String clientId);

    Optional<Message> findFirstByChatIdAndIdGreaterThanAndSenderIdNotAndTypeOrderByIdAsc(
            Long chatId, Long id, Long senderId, MessageType type);

    long countByChatIdAndIdGreaterThanAndSenderIdNotAndType(Long chatId, Long id, Long senderId, MessageType type);

    @Modifying(flushAutomatically = true)
    @Query("delete from Message m where m.chat.id = :chatId")
    void deleteAllByChatId(@Param("chatId") Long chatId);
}
