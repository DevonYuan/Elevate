package com.elevate.backend.community;

import jakarta.validation.constraints.NotNull;

public record ProjectActivityRequest(@NotNull ActivityType type) {
}
