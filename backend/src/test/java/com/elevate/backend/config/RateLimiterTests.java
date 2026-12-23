package com.elevate.backend.config;

import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimiterTests {

	@Test
	void allowsRequestsUpToLimitThenRejects() {
		RateLimiter limiter = new RateLimiter();
		Duration window = Duration.ofMinutes(1);

		assertThat(limiter.tryAcquire("ip-1", 2, window)).isTrue();
		assertThat(limiter.tryAcquire("ip-1", 2, window)).isTrue();
		assertThat(limiter.tryAcquire("ip-1", 2, window)).isFalse();
		assertThat(limiter.tryAcquire("ip-2", 2, window)).isTrue();
	}

	@Test
	void resetsAfterWindowElapses() throws Exception {
		RateLimiter limiter = new RateLimiter();
		Duration window = Duration.ofMillis(40);

		assertThat(limiter.tryAcquire("ip-1", 1, window)).isTrue();
		assertThat(limiter.tryAcquire("ip-1", 1, window)).isFalse();
		Thread.sleep(60);
		assertThat(limiter.tryAcquire("ip-1", 1, window)).isTrue();
	}

	@Test
	void zeroLimitDisablesLimiting() {
		RateLimiter limiter = new RateLimiter();

		for (int i = 0; i < 5; i++) {
			assertThat(limiter.tryAcquire("ip-1", 0, Duration.ofMinutes(1))).isTrue();
		}
	}

}
