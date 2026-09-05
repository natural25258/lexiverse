package com.lexiverse.common;

import lombok.Getter;

/** 业务错误码，与前端契约（DD-一 2.1） */
@Getter
public enum ErrorCode {
    OK(0, "ok"),
    BAD_PARAM(40001, "参数错误"),
    UNAUTHORIZED(40101, "未登录或登录已过期"),
    BAD_CREDENTIAL(40102, "用户名或密码错误"),
    USERNAME_EXISTS(40103, "用户名已存在"),
    QUOTA_EXCEEDED(40301, "今日生成额度已用完"),
    TASK_RUNNING(40302, "已有任务进行中"),
    NOT_FOUND(40401, "资源不存在"),
    TOO_FREQUENT(42901, "请求过于频繁"),
    INTERNAL(50001, "服务内部错误");

    private final int code;
    private final String message;

    ErrorCode(int code, String message) {
        this.code = code;
        this.message = message;
    }
}
