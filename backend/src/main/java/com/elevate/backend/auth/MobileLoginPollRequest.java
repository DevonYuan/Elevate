package com.elevate.backend.auth;

import jakarta.validation.constraints.NotBlank;

public record MobileLoginPollRequest(@NotBlank String loginId) {
}
