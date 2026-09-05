package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class SyllabusWord {
    private Long id;
    private Long userId;
    private String wordText;
    private String definition;
    /** CET4/CET6/KAOYAN/TOEFL/CUSTOM */
    private String difficulty;
    private LocalDateTime createdAt;
}
