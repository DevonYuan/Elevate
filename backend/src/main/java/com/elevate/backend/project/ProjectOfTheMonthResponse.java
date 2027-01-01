package com.elevate.backend.project;

/**
 * Most recent completed month's featured project: the project that received the
 * most GitHub stars during the previous UTC month ({@code YYYY-MM}).
 * {@code project} is {@code null} and {@code starsReceived} is {@code 0} when no
 * project gained stars during that month.
 */
public record ProjectOfTheMonthResponse(String month, ProjectResponse project, int starsReceived) {
}
