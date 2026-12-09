package com.lexiverse.util;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 简化词干还原 + 命中判定（DD-三 2）。
 *
 * 命中规则：文章 token 与目标词分别做词干还原后：
 *   ① 完全相等；或
 *   ② 一方是另一方的前缀，且较短一方长度 ≥ 4、两者长度差 ≤ 2
 *      （覆盖 advocated/advocate 这类去 ed 后的词尾差异；
 *       长度差限制是为了挡掉 undermine/under、careless/care 这类纯前缀误命中）
 *
 * 设计测试用例对照：
 *   H1 advocate  / advocated      → 命中（前缀容错）
 *   H2 study     / studies        → 命中（ies→y）
 *   H3 deteriorate / deterioration→ 不命中（tion 不还原，方案甲：软校验+Prompt补偿）
 *   H4 resilience / resilient     → 不命中
 *   H5 less      / careless       → 不命中（ss 不剥）
 *   H6 run       / running        → 命中（ing 剥除 + 双写辅音修复）
 *   H7 undermine / under          → 不命中（长度差 5，纯前缀不算命中）
 */
public final class Stemmer {

    private Stemmer() {}

    private static final Pattern TOKEN = Pattern.compile("[A-Za-z]+");

    public static String stem(String raw) {
        String t = raw.toLowerCase();
        // ies → y（studies → study）
        if (t.endsWith("ies") && t.length() > 4) {
            return t.substring(0, t.length() - 3) + "y";
        }
        // es → 去 es（仅限 s/x/z/h 之后：boxes→box, watches→watch）
        // 其余情况只去 s（advocates→advocate，而不是 advocat）
        if (t.endsWith("es") && !t.endsWith("ss") && t.length() > 3) {
            char beforeEs = t.charAt(t.length() - 3);
            if (beforeEs == 's' || beforeEs == 'x' || beforeEs == 'z' || beforeEs == 'h') {
                return maybeTrimDouble(t.substring(0, t.length() - 2));
            }
            return t.substring(0, t.length() - 1);
        }
        // (非 ss 的) s → 去 s（advocates → advocate）
        if (t.endsWith("s") && !t.endsWith("ss") && t.length() > 2) {
            return t.substring(0, t.length() - 1);
        }
        // ing → 去 ing（running → runn → 双写修复 → run）
        if (t.endsWith("ing") && t.length() > 5) {
            return maybeTrimDouble(t.substring(0, t.length() - 3));
        }
        // ed → 去 ed（advocated → advocat；与 advocate 靠前缀容错命中）
        if (t.endsWith("ed") && t.length() > 4) {
            return maybeTrimDouble(t.substring(0, t.length() - 2));
        }
        return t;
    }

    /** 剥后缀后结尾若是双写辅音（runn/stopp），再剥一个：running→run */
    private static String maybeTrimDouble(String t) {
        int n = t.length();
        if (n >= 4) {
            char a = t.charAt(n - 1), b = t.charAt(n - 2);
            if (a == b && !isVowel(a)) {
                return t.substring(0, n - 1);
            }
        }
        return t;
    }

    private static boolean isVowel(char c) {
        return "aeiou".indexOf(c) >= 0;
    }

    /** 词元命中判定（目标词 vs 文章中的词形） */
    public static boolean matches(String target, String tokenInText) {
        String a = stem(target), b = stem(tokenInText);
        if (a.equals(b)) return true;
        // 长度差限制：undermine(9) / under(5) 这种纯前缀不是同一词，长度差 5 > 2 直接挡掉
        if (Math.abs(a.length() - b.length()) > 2) return false;
        if (a.length() >= 4 && b.startsWith(a)) return true;
        if (b.length() >= 4 && a.startsWith(b)) return true;
        return false;
    }

    /** 遍历文章全部英文词元，返回与目标词匹配的词形列表（原文大小写保留） */
    public static java.util.List<String> findOccurrences(String passage, String target) {
        java.util.List<String> hits = new java.util.ArrayList<>();
        Matcher m = TOKEN.matcher(passage);
        while (m.find()) {
            if (matches(target, m.group())) {
                hits.add(m.group());
            }
        }
        return hits;
    }
}
