package com.elevate.backend.community;

import java.time.Instant;

/**
 * Lightweight projection of an activity row used for time-series aggregation.
 */
public record ProjectActivityEvent(Instant occurredAt, ActivityType type) {
}
