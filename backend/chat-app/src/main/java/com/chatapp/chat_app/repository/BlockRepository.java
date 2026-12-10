package com.chatapp.chat_app.repository;

import com.chatapp.chat_app.model.Block;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Set;

public interface BlockRepository extends JpaRepository<Block, Long> {

    boolean existsByBlockerIdAndBlockedId(Long blockerId, Long blockedId);

    void deleteByBlockerIdAndBlockedId(Long blockerId, Long blockedId);

    // everyone who has a block with this user, in either direction
    @Query("""
            select case when b.blocker.id = :userId then b.blocked.id else b.blocker.id end
            from Block b
            where b.blocker.id = :userId or b.blocked.id = :userId
            """)
    Set<Long> findHiddenUserIds(@Param("userId") Long userId);

    @Query("select b.blocked.id from Block b where b.blocker.id = :blockerId")
    Set<Long> findBlockedIdsByBlocker(@Param("blockerId") Long blockerId);
}