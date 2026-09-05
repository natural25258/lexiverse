package com.lexiverse.mapper;

import com.lexiverse.entity.Word;
import org.apache.ibatis.annotations.*;
import java.time.LocalDate;
import java.util.List;

public interface WordMapper {

    @Insert("INSERT INTO word (user_id, text, definition, source) " +
            "VALUES (#{userId}, #{text}, #{definition}, #{source})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Word word);

    @Select("SELECT * FROM word WHERE user_id=#{userId} AND text=#{text} AND deleted=0")
    Word selectByUserAndText(@Param("userId") Long userId, @Param("text") String text);

    @Select("<script>" +
            "SELECT * FROM word WHERE user_id=#{userId} AND deleted=0" +
            "<if test='status != null'> AND status=#{status}</if>" +
            "<if test='keyword != null and keyword != \"\"'> AND text LIKE CONCAT('%', #{keyword}, '%')</if>" +
            " ORDER BY created_at DESC LIMIT #{offset}, #{limit}" +
            "</script>")
    List<Word> selectPage(@Param("userId") Long userId, @Param("status") Integer status,
                          @Param("keyword") String keyword,
                          @Param("offset") int offset, @Param("limit") int limit);

    @Select("<script>" +
            "SELECT * FROM word WHERE user_id=#{userId} AND deleted=0 AND next_review_date IS NOT NULL" +
            " AND next_review_date &lt;= #{today} ORDER BY next_review_date ASC LIMIT #{limit}" +
            "</script>")
    List<Word> selectDueForReview(@Param("userId") Long userId, @Param("today") LocalDate today,
                                  @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM word WHERE user_id=#{userId} AND deleted=0")
    int countByUser(@Param("userId") Long userId);

    @Select("<script>" +
            "SELECT * FROM word WHERE id IN " +
            "<foreach item='id' collection='ids' open='(' separator=',' close=')'>#{id}</foreach>" +
            " AND deleted=0" +
            "</script>")
    List<Word> selectByIds(@Param("ids") List<Long> ids);

    @Select("SELECT * FROM word WHERE id=#{id} AND deleted=0")
    Word selectById(@Param("id") Long id);

    @Update("UPDATE word SET status=#{status} WHERE id=#{id}")
    int updateStatus(@Param("id") Long id, @Param("status") Integer status);

    @Update("UPDATE word SET easiness=#{easiness}, interval_days=#{intervalDays}, reps=#{reps}, " +
            "next_review_date=#{nextReviewDate}, last_reviewed_at=NOW(), " +
            "status=#{status} WHERE id=#{id}")
    int updateReviewState(@Param("id") Long id, @Param("easiness") double easiness,
                          @Param("intervalDays") int intervalDays, @Param("reps") int reps,
                          @Param("nextReviewDate") LocalDate nextReviewDate,
                          @Param("status") int status);

    @Update("UPDATE word SET deleted=1 WHERE id=#{id} AND user_id=#{userId}")
    int softDelete(@Param("id") Long id, @Param("userId") Long userId);
}
