package com.lexiverse.service;

import java.util.regex.Pattern;

/** 单词格式校验正则（导入/手动添加/阅读收词共用） */
public final class WordServiceHelper {
    public static final Pattern WORD_PATTERN = Pattern.compile("^[a-zA-Z][a-zA-Z'-]*$");

    private WordServiceHelper() {}
}
