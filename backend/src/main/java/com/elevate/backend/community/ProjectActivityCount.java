package com.elevate.backend.community;

import java.util.UUID;

/**
 * Aggregated activity count for a single project and activity type.
 */
public record ProjectActivityCount(UUID projectId, ActivityType type, long total) {
}
