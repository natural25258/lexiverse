package com.lexiverse.mapper;

import com.lexiverse.entity.User;
import org.apache.ibatis.annotations.*;

public interface UserMapper {

    @Insert("INSERT INTO `user` (username, password_hash, nickname, difficulty, quota_date, daily_quota_used) " +
            "VALUES (#{username}, #{passwordHash}, #{nickname}, #{difficulty}, #{quotaDate}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(User user);

    @Select("SELECT * FROM `user` WHERE username = #{username}")
    User selectByUsername(@Param("username") String username);

    @Select("SELECT * FROM `user` WHERE id = #{id}")
    User selectById(@Param("id") Long id);

    @Update("UPDATE `user` SET difficulty = #{difficulty} WHERE id = #{id}")
    int updateDifficulty(@Param("id") Long id, @Param("difficulty") String difficulty);

    @Update("UPDATE `user` SET nickname = #{nickname} WHERE id = #{id}")
    int updateNickname(@Param("id") Long id, @Param("nickname") String nickname);

    /**
     * 额度扣减（编码清单 B3：乐观锁防超卖）。
     * quota_date != 今日 视为新的一天，同时重置计数；影响行数=0 表示额度已满或并发竞争失败。
     */
    @Update("UPDATE `user` SET " +
            "daily_quota_used = IF(quota_date = #{today}, daily_quota_used + 1, 1), " +
            "quota_date = #{today} " +
            "WHERE id = #{id} " +
            "AND (quota_date != #{today} OR daily_quota_used < #{quotaLimit})")
    int tryConsumeQuota(@Param("id") Long id, @Param("today") java.time.LocalDate today,
                        @Param("quotaLimit") int quotaLimit);

    /** 生成分配额度（任务失败退款等场景） */
    @Update("UPDATE `user` SET daily_quota_used = GREATEST(0, daily_quota_used - 1) " +
            "WHERE id = #{id} AND quota_date = #{today}")
    int refundQuota(@Param("id") Long id, @Param("today") java.time.LocalDate today);
}
