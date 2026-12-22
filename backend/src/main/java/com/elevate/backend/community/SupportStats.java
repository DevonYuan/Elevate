package com.elevate.backend.community;

/**
 * Public contribution stats: deduplicated on-platform support a member has given
 * to other members' projects, and support their own projects have received.
 */
public record SupportStats(long supportGiven, long supportReceived) {

	public static final SupportStats EMPTY = new SupportStats(0, 0);

}
