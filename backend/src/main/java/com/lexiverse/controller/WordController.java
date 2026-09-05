package com.lexiverse.controller;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.service.DictService;
import com.lexiverse.service.SyllabusService;
import com.lexiverse.service.ImportFileService;
import com.lexiverse.service.WordService;
import com.lexiverse.util.AuthContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class WordController {

    private final WordService wordService;
    private final ImportFileService importFileService;
    private final SyllabusService syllabusService;
    private final DictService dictService;

    // ---------- 生词本 ----------

    @GetMapping("/words")
    public ApiResponse<Map<String, Object>> list(@RequestParam(required = false) Integer status,
                                                 @RequestParam(required = false) String keyword,
                                                 @RequestParam(defaultValue = "1") int page,
                                                 @RequestParam(defaultValue = "50") int size) {
        return ApiResponse.ok(wordService.listWords(AuthContext.currentUserId(), status, keyword, page, size));
    }

    @PostMapping("/words")
    public ApiResponse<Map<String, Object>> add(@RequestBody Map<String, String> body) {
        return ApiResponse.ok(wordService.addWord(AuthContext.currentUserId(),
                body.get("text"), body.get("definition")));
    }

    @PostMapping("/words/import")
    public ApiResponse<Map<String, Object>> importText(@RequestBody Map<String, String> body) {
        return ApiResponse.ok(wordService.importText(AuthContext.currentUserId(), body.get("text")));
    }

    /** 阅读页/复盘页收词；articleId 可选，传入时回填 article_word.word_id（DD-二 2.2） */
    @PostMapping("/words/collect")
    public ApiResponse<Map<String, Object>> collect(@RequestBody Map<String, Object> body) {
        Long articleId = body.get("articleId") == null ? null
                : Long.valueOf(String.valueOf(body.get("articleId")));
        return ApiResponse.ok(wordService.collectFromReading(AuthContext.currentUserId(),
                (String) body.get("text"), (String) body.get("definition"), articleId));
    }

    @PostMapping("/words/import-file")
    public ApiResponse<Map<String, Object>> importFile(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(importFileService.importFile(AuthContext.currentUserId(), file));
    }

    @GetMapping("/words/due")
    public ApiResponse<Map<String, Object>> due(@RequestParam(defaultValue = "15") int limit) {
        List<?> items = wordService.dueWords(AuthContext.currentUserId(), limit);
        return ApiResponse.ok(Map.of("date", java.time.LocalDate.now().toString(), "items", items));
    }

    @DeleteMapping("/words/{id}")
    public ApiResponse<Map<String, Object>> delete(@PathVariable Long id) {
        wordService.deleteWord(AuthContext.currentUserId(), id);
        return ApiResponse.ok(Map.of("ok", true));
    }

    // ---------- 自定义词库（探索模式 R-3 前置） ----------

    /** multipart 上传（csv/xlsx）或文本粘贴（text 表单字段），二选一 */
    @PostMapping("/syllabus/upload")
    public ApiResponse<Map<String, Object>> uploadSyllabus(
            @RequestParam(required = false) MultipartFile file,
            @RequestParam(required = false) String text) {
        Long userId = AuthContext.currentUserId();
        Map<String, Object> data;
        if (file != null && !file.isEmpty()) {
            data = syllabusService.uploadFile(userId, file);
        } else if (text != null && !text.isBlank()) {
            data = syllabusService.uploadText(userId, text);
        } else {
            throw new BizException(ErrorCode.BAD_PARAM, "请上传文件或粘贴词库文本");
        }
        return ApiResponse.ok(data);
    }

    // ---------- 词典 ----------

    @GetMapping("/dict/{word}")
    public ApiResponse<Map<String, Object>> dict(@PathVariable String word) {
        return ApiResponse.ok(dictService.lookup(AuthContext.currentUserId(), word));
    }
}
