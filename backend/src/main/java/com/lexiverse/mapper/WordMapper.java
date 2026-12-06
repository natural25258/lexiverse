package com.lexiverse.mapper;

import com.lexiverse.entity.Word;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.util.List;

public interface WordMapper {

    @Insert("INSERT INTO word (user_id, text, definition, source, next_review_date) " +
            "VALUES (#{userId}, #{text}, #{definition}, #{source}, #{nextReviewDate})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Word word);

    /** 含软删行的查重（W6：软删词复活判定用）；text 统一小写存储，参数须已 lower-case */
    @Select("SELECT * FROM word WHERE user_id = #{userId} AND text = #{text}")
    Word selectIncludeDeleted(@Param("userId") Long userId, @Param("text") String text);

    @Select("SELECT * FROM word WHERE user_id = #{userId} AND text = #{text} AND deleted = 0")
    Word selectByUserAndText(@Param("userId") Long userId, @Param("text") String text);

    /** 软删词复活：恢复可见并更新释义 */
    @Update("UPDATE word SET deleted = 0, definition = #{definition}, updated_at = NOW() " +
            "WHERE id = #{id} AND user_id = #{userId}")
    int revive(@Param("id") Long id, @Param("userId") Long userId,
               @Param("definition") String definition);

    @Select("<script>" +
            "SELECT * FROM word WHERE user_id = #{userId} AND deleted = 0" +
            "<if test='status != null'> AND status = #{status}</if>" +
            "<if test='keyword != null and keyword != \"\"'> AND text LIKE CONCAT('%', #{keyword}, '%')</if>" +
            " ORDER BY created_at DESC LIMIT #{offset}, #{limit}" +
            "</script>")
    List<Word> selectPage(@Param("userId") Long userId, @Param("status") Integer status,
                          @Param("keyword") String keyword,
                          @Param("offset") int offset, @Param("limit") int limit);

    @Select("<script>" +
            "SELECT COUNT(*) FROM word WHERE user_id = #{userId} AND deleted = 0" +
            "<if test='status != null'> AND status = #{status}</if>" +
            "<if test='keyword != null and keyword != \"\"'> AND text LIKE CONCAT('%', #{keyword}, '%')</if>" +
            "</script>")
    int countPage(@Param("userId") Long userId, @Param("status") Integer status,
                  @Param("keyword") String keyword);

    @Select("SELECT * FROM word WHERE user_id = #{userId} AND deleted = 0 " +
            "AND next_review_date IS NOT NULL AND next_review_date <= #{today} " +
            "ORDER BY next_review_date ASC LIMIT #{limit}")
    List<Word> selectDueForReview(@Param("userId") Long userId, @Param("today") LocalDate today,
                                  @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM word WHERE user_id = #{userId} AND deleted = 0 AND status = 3")
    int countMasteredByUser(@Param("userId") Long userId);

    @Select("SELECT COUNT(*) FROM word WHERE user_id = #{userId} AND deleted = 0 " +
            "AND next_review_date IS NOT NULL AND next_review_date <= #{today}")
    int countDueForReview(@Param("userId") Long userId, @Param("today") LocalDate today);

    @Select("<script>" +
            "SELECT * FROM word WHERE user_id = #{userId} AND id IN " +
            "<foreach item='id' collection='ids' open='(' separator=',' close=')'>#{id}</foreach>" +
            " AND deleted = 0" +
            "</script>")
    List<Word> selectByIds(@Param("userId") Long userId, @Param("ids") List<Long> ids);

    @Select("SELECT * FROM word WHERE id = #{id} AND user_id = #{userId} AND deleted = 0")
    Word selectById(@Param("id") Long id, @Param("userId") Long userId);

    @Update("UPDATE word SET status = #{status} WHERE id = #{id} AND user_id = #{userId}")
    int updateStatus(@Param("id") Long id, @Param("userId") Long userId, @Param("status") Integer status);

    @Update("UPDATE word SET easiness = #{easiness}, interval_days = #{intervalDays}, reps = #{reps}, " +
            "next_review_date = #{nextReviewDate}, last_reviewed_at = NOW(), status = #{status}, " +
            "updated_at = NOW() WHERE id = #{id} AND user_id = #{userId}")
    int updateReviewState(@Param("id") Long id, @Param("userId") Long userId,
                          @Param("easiness") double easiness, @Param("intervalDays") int intervalDays,
                          @Param("reps") int reps, @Param("nextReviewDate") LocalDate nextReviewDate,
                          @Param("status") int status);

    @Update("UPDATE word SET deleted = 1, updated_at = NOW() WHERE id = #{id} AND user_id = #{userId} AND deleted = 0")
    int softDelete(@Param("id") Long id, @Param("userId") Long userId);
}
