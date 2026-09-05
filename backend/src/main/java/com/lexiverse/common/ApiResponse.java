package com.lexiverse.common;

import com.fasterxml.jackson.annotation.JsonInclude;

/** 统一响应体 { code, data, message } —— 前端拦截器按此解包 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ApiResponse<T> {
    private int code;
    private T data;
    private String message;

    public static <T> ApiResponse<T> ok(T data) {
        ApiResponse<T> r = new ApiResponse<>();
        r.code = 0;
        r.data = data;
        r.message = "ok";
        return r;
    }

    public static ApiResponse<Void> error(ErrorCode ec, String message) {
        ApiResponse<Void> r = new ApiResponse<>();
        r.code = ec.getCode();
        r.message = message != null ? message : ec.getMessage();
        return r;
    }

    public int getCode() { return code; }
    public T getData() { return data; }
    public String getMessage() { return message; }
}
