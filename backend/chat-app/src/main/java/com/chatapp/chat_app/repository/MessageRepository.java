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
