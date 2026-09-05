package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 文件导入解析（xlsx / csv）——W1/W2：
 * - 编码探测：UTF-8 失败降级 GBK（中文 Excel 导出 CSV 常见 GBK）
 * - 行号语义：Excel 数据行号（表头自动探测跳过）
 * - 结构化错误反馈与文本导入一致
 */
@Service
@RequiredArgsConstructor
public class ImportFileService {

    private final WordService wordService;
    private static final Pattern WORD_PATTERN = WordServiceHelper.WORD_PATTERN;

    public Map<String, Object> importFile(Long userId, MultipartFile file) {
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase();
        if (name.endsWith(".xlsx")) {
            return importXlsx(userId, file);
        } else if (name.endsWith(".csv")) {
            return importCsv(userId, file);
        }
        throw new BizException(ErrorCode.BAD_PARAM, "仅支持 .xlsx / .csv 文件");
    }

    private Map<String, Object> importXlsx(Long userId, MultipartFile file) {
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(file.getBytes()))) {
            Sheet sheet = wb.getSheetAt(0);
            List<String> lines = new ArrayList<>();
            int firstDataRow = sheet.getFirstRowNum();
            boolean skippedHeader = false;
            for (int i = firstDataRow; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                String cell1 = cellText(row.getCell(0));
                String cell2 = cellText(row.getCell(1));
                if (cell1.isEmpty() && cell2.isEmpty()) continue;
                // 表头探测：首行首列不是合法单词即视为表头（W1）
                if (!skippedHeader && i == firstDataRow && !WORD_PATTERN.matcher(cell1).matches()) {
                    skippedHeader = true;
                    continue;
                }
                lines.add(cell2.isEmpty() ? cell1 : cell1 + "|" + cell2);
            }
            return wordService.importText(userId, String.join("\n", lines));
        } catch (BizException e) {
            throw e;
        } catch (Exception e) {
            throw new BizException(ErrorCode.BAD_PARAM, "Excel 文件解析失败，请检查格式");
        }
    }

    private Map<String, Object> importCsv(Long userId, MultipartFile file) {
        try {
            byte[] bytes = file.getBytes();
            String content = decodeWithFallback(bytes);  // W2 编码探测
            if (content == null) {
                throw new BizException(ErrorCode.BAD_PARAM, "CSV 编码无法识别（请另存为 UTF-8 或 GBK）");
            }
            // 去除 BOM
            if (content.startsWith("\uFEFF")) content = content.substring(1);
            String[] rows = content.split("\r?\n");
            List<String> lines = new ArrayList<>();
            boolean skippedHeader = false;
            for (String row : rows) {
                String s = row.trim();
                if (s.isEmpty()) continue;
                String[] cols = s.split("[,\t]", 2);
                String wordCol = cols[0].trim();
                if (!skippedHeader && !WORD_PATTERN.matcher(wordCol).matches()
                        && lines.isEmpty()) {
                    skippedHeader = true;  // 首个数据行且非单词 → 表头
                    continue;
                }
                lines.add(cols.length > 1 ? wordCol + "|" + cols[1].trim() : wordCol);
            }
            return wordService.importText(userId, String.join("\n", lines));
        } catch (BizException e) {
            throw e;
        } catch (Exception e) {
            throw new BizException(ErrorCode.BAD_PARAM, "CSV 文件解析失败");
        }
    }

    /** UTF-8 严格解码失败 → GBK；都失败返回 null */
    private String decodeWithFallback(byte[] bytes) {
        try {
            return new String(bytes, StandardCharsets.UTF_8);
        } catch (Exception ignored) { }
        try {
            String gbk = new String(bytes, Charset.forName("GBK"));
            // GBK 兜底成功率探测：无替换字符即认为有效
            if (!gbk.contains("\uFFFD")) return gbk;
        } catch (Exception ignored) { }
        return null;
    }

    private String cellText(Cell cell) {
        if (cell == null) return "";
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue().trim();
            case NUMERIC -> {
                double v = cell.getNumericCellValue();
                if (v == Math.floor(v)) yield String.valueOf((long) v);
                yield String.valueOf(v);
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> "";
        };
    }
}
