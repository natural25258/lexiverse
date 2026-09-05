package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.mapper.SyllabusWordMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.*;

/**
 * 自定义词库上传（DD-一 2.6）：一词库模型——再次上传覆盖更新。
 * 解析复用 ImportFileParser（csv/xlsx），文本粘贴走同一 parseText。
 * 校验：去重后 ≤5000 词；返回结构化行号错误（R-4 同款契约，明细上限 50 条）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SyllabusService {

    private static final int MAX_WORDS = 5000;
    private static final int MAX_ERRORS = 50;

    private final SyllabusWordMapper syllabusWordMapper;
    private final ImportFileParser importFileParser;

    public Map<String, Object> uploadFile(Long userId, MultipartFile file) {
        try {
            ImportFileParser.ParsedFile parsed = importFileParser.parse(
                    file.getBytes(), file.getOriginalFilename(), file.getContentType(), MAX_WORDS);
            return doUpload(userId, parsed.rows());
        } catch (BizException e) {
            throw e;
        } catch (Exception e) {
            throw new BizException(ErrorCode.BAD_PARAM, "文件解析失败：" + e.getMessage());
        }
    }

    public Map<String, Object> uploadText(Long userId, String text) {
        List<String[]> rows = new ArrayList<>();
        for (String line : text.split("\\r?\\n")) {
            if (!line.isBlank()) {
                rows.add(line.split("[\\t,]", 2));
            }
        }
        return doUpload(userId, rows);
    }

    @Transactional
    public Map<String, Object> doUpload(Long userId, List<String[]> rows) {
        if (rows == null || rows.isEmpty()) {
            throw new BizException(ErrorCode.BAD_PARAM, "词库内容为空");
        }
        Map<String, String> words = new LinkedHashMap<>();   // word -> definition（保留首次）
        List<Map<String, Object>> errors = new ArrayList<>();
        int line = 0;
        for (String[] row : rows) {
            line++;
            if (row.length == 0) continue;
            String word = row[0].trim().toLowerCase();
            String definition = row.length > 1 ? row[1].trim() : "";
            if (!WordServiceHelper.WORD_PATTERN.matcher(word).matches()) {
                if (errors.size() < MAX_ERRORS) {
                    errors.add(Map.of("line", line, "text", truncate(word), "reason", "非合法单词"));
                }
                continue;
            }
            if (word.length() > 64) {
                if (errors.size() < MAX_ERRORS) {
                    errors.add(Map.of("line", line, "text", truncate(word), "reason", "单词过长"));
                }
                continue;
            }
            words.putIfAbsent(word, definition.isEmpty() ? null
                    : (definition.length() > 500 ? definition.substring(0, 500) : definition));
        }
        if (words.isEmpty()) {
            throw new BizException(ErrorCode.BAD_PARAM, "未解析到任何有效单词");
        }
        if (words.size() > MAX_WORDS) {
            throw new BizException(ErrorCode.BAD_PARAM, "词库超出上限（去重后 ≤" + MAX_WORDS + " 词）");
        }

        syllabusWordMapper.deleteCustomByUser(userId);
        for (Map.Entry<String, String> e : words.entrySet()) {
            syllabusWordMapper.insertCustom(userId, e.getKey(), e.getValue());
        }

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("wordCount", words.size());
        if (!errors.isEmpty()) {
            data.put("errors", errors);
        }
        return data;
    }

    private String truncate(String s) {
        return s.length() > 64 ? s.substring(0, 64) : s;
    }
}
