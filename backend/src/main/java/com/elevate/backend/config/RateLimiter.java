package com.elevate.backend.config;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Minimal in-memory fixed-window rate limiter used to protect public and
 * GitHub-quota-consuming endpoints. {@code limit <= 0} disables limiting.
 *
 * <p>
 * Appropriate for a single-instance deployment; a shared store (for example
 * Redis) would be required if the backend is scaled horizontally.
 */
@Component
public class RateLimiter {

	private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

	public boolean tryAcquire(String key, int limit, Duration window) {
		if (limit <= 0) {
			return true;
		}
		Instant now = Instant.now();
		AtomicBoolean allowed = new AtomicBoolean(false);
		windows.compute(key, (ignored, current) -> {
			if (current == null || !now.isBefore(current.resetAt())) {
				allowed.set(true);
				return new Window(now.plus(window), 1);
			}
			if (current.count() < limit) {
				allowed.set(true);
				return new Window(current.resetAt(), current.count() + 1);
			}
			return current;
		});
		return allowed.get();
	}

	public void clear() {
		windows.clear();
	}

	private record Window(Instant resetAt, int count) {
	}

}
