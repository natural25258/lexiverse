package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class DictCache {
    private Long id;
    private String wordText;
    private String enDefinition;
    private String cnDefinition;
    /** syllabus / llm */
    private String source;
    private LocalDateTime createdAt;
}
