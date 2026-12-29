package com.elevate.backend.project;

/**
 * Current month's featured project: the project that received the most GitHub
 * stars in the current UTC month ({@code YYYY-MM}). {@code project} is
 * {@code null} and {@code starsReceived} is {@code 0} when no project has
 * gained stars this month yet.
 */
public record ProjectOfTheMonthResponse(String month, ProjectResponse project, int starsReceived) {
}
