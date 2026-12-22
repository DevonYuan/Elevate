package com.elevate.backend.project;

import java.util.List;

public record ProjectFeedResponse(List<ProjectResponse> items, int page, int size, long total, boolean hasMore) {
}
