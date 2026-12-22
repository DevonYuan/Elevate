package com.elevate.backend.integration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Retrieves and caches public GitHub repository statistics (stars and forks).
 *
 * <p>
 * Cache rows are stored in {@code github_repository_cache} and refreshed when
 * older than the configured TTL. Refreshes are sent as conditional requests using
 * the stored ETag when available. If GitHub can't be reached (network error, rate
 * limit, 5xx), stale cached values are served when present and the project is
 * still returned. A 404 (missing or private repository) is cached as unavailable
 * until the TTL expires.
 *
 * <p>
 * Resolution deliberately runs with {@code NOT_SUPPORTED} transaction propagation
 * so cache writes commit immediately even when resolving from a read-only project
 * query, and so database connections are not held during GitHub HTTP calls.
 */
@Service
public class GitHubStatsService {

	private static final Logger log = LoggerFactory.getLogger(GitHubStatsService.class);

	private static final Duration DEFAULT_TTL = Duration.ofMinutes(10);

	private final GitHubRepositoryCacheRepository cache;

	private final GitHubClient client;

	private final Duration ttl;

	public GitHubStatsService(GitHubRepositoryCacheRepository cache, GitHubClient client,
			@Value("${app.github.stats-ttl:PT10M}") Duration ttl) {
		this.cache = cache;
		this.client = client;
		this.ttl = ttl == null || ttl.isNegative() ? DEFAULT_TTL : ttl;
	}

	/**
	 * Resolve stats for the given repository references, keyed by
	 * {@link GitHubRepositoryRef#cacheKey()}. Missing results mean the stats are
	 * unavailable.
	 */
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public Map<String, GitHubRepositoryStats> statsForRefs(Collection<GitHubRepositoryRef> refs,
			boolean forceRefresh) {
		Map<String, GitHubRepositoryRef> unique = new LinkedHashMap<>();
		if (refs != null) {
			for (GitHubRepositoryRef ref : refs) {
				if (ref != null) {
					unique.putIfAbsent(ref.cacheKey(), ref);
				}
			}
		}
		return resolveRefs(unique, forceRefresh);
	}

	/**
	 * Resolve stats for a single project's GitHub URL. Returns {@code null} when the
	 * URL isn't a repository URL or the stats are unavailable.
	 */
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public GitHubRepositoryStats statsForUrl(String githubUrl, boolean forceRefresh) {
		Optional<GitHubRepositoryRef> ref = GitHubRepositoryRef.parse(githubUrl);
		if (ref.isEmpty()) {
			return null;
		}
		Map<String, GitHubRepositoryRef> refs = new LinkedHashMap<>();
		refs.put(ref.get().cacheKey(), ref.get());
		return resolveRefs(refs, forceRefresh).get(ref.get().cacheKey());
	}

	private Map<String, GitHubRepositoryStats> resolveRefs(Map<String, GitHubRepositoryRef> refs,
			boolean forceRefresh) {
		if (refs.isEmpty()) {
			return Map.of();
		}
		Instant now = Instant.now();
		Map<String, GitHubRepositoryCache> cached = new HashMap<>();
		for (GitHubRepositoryCache row : cache.findByRepositoryFullNameIn(refs.keySet())) {
			cached.put(row.getRepositoryFullName(), row);
		}

		List<GitHubRepositoryRef> toFetch = new ArrayList<>();
		for (Map.Entry<String, GitHubRepositoryRef> entry : refs.entrySet()) {
			GitHubRepositoryCache row = cached.get(entry.getKey());
			if (forceRefresh || row == null || isStale(row, now)) {
				toFetch.add(entry.getValue());
			}
		}

		Map<String, Outcome> outcomes = fetchAll(toFetch, cached, now);

		Map<String, GitHubRepositoryStats> result = new HashMap<>();
		for (Map.Entry<String, GitHubRepositoryRef> entry : refs.entrySet()) {
			String key = entry.getKey();
			GitHubRepositoryRef ref = entry.getValue();
			Outcome outcome = outcomes.get(key);
			if (outcome == null) {
				GitHubRepositoryStats cachedStats = cachedStats(ref, cached.get(key));
				if (cachedStats != null) {
					result.put(key, cachedStats);
				}
				continue;
			}
			switch (outcome.kind()) {
				case FRESH -> result.put(key, outcome.stats());
				case FAILED -> {
					GitHubRepositoryStats stale = cachedStats(ref, cached.get(key));
					if (stale != null) {
						result.put(key, stale);
					}
				}
				case UNAVAILABLE -> {
					// Repository missing/private; nothing to expose until the cache expires.
				}
			}
		}
		return result;
	}

	private boolean isStale(GitHubRepositoryCache row, Instant now) {
		Instant fetchedAt = row.getFetchedAt();
		return fetchedAt == null || !fetchedAt.plus(ttl).isAfter(now);
	}

	private GitHubRepositoryStats cachedStats(GitHubRepositoryRef ref, GitHubRepositoryCache row) {
		if (row == null || row.getStars() == null || row.getForks() == null) {
			return null;
		}
		return new GitHubRepositoryStats(ref.fullName(), row.getStars(), row.getForks(), row.getFetchedAt());
	}

	private Map<String, Outcome> fetchAll(List<GitHubRepositoryRef> refs,
			Map<String, GitHubRepositoryCache> cached, Instant now) {
		if (refs.isEmpty()) {
			return Map.of();
		}
		Map<String, Outcome> outcomes = new ConcurrentHashMap<>();
		try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
			List<Future<?>> futures = new ArrayList<>();
			for (GitHubRepositoryRef ref : refs) {
				futures.add(executor.submit(() -> outcomes.put(ref.cacheKey(),
						fetchAndStore(ref, cached.get(ref.cacheKey()), now))));
			}
			for (Future<?> future : futures) {
				try {
					future.get();
				}
				catch (InterruptedException ex) {
					Thread.currentThread().interrupt();
					break;
				}
				catch (Exception ex) {
					log.warn("GitHub stats fetch task failed: {}", ex.getMessage());
				}
			}
		}
		return outcomes;
	}

	private Outcome fetchAndStore(GitHubRepositoryRef ref, GitHubRepositoryCache existing, Instant now) {
		String key = ref.cacheKey();
		String etag = existing == null ? null : existing.getEtag();
		GitHubClient.FetchResult fetched;
		try {
			fetched = client.fetchRepository(ref, etag);
		}
		catch (RuntimeException ex) {
			log.warn("GitHub client failure for {}", ref.fullName(), ex);
			return Outcome.failed();
		}
		return switch (fetched.status()) {
			case OK -> {
				int stars = toCacheInt(fetched.stars());
				int forks = toCacheInt(fetched.forks());
				GitHubRepositoryCache row = existing != null ? existing
						: new GitHubRepositoryCache(key, stars, forks, fetched.etag(), now);
				if (existing != null) {
					row.replace(stars, forks, fetched.etag(), now);
				}
				cache.save(row);
				yield Outcome.fresh(new GitHubRepositoryStats(ref.fullName(), stars, forks, now));
			}
			case NOT_MODIFIED -> {
				if (existing == null || existing.getStars() == null || existing.getForks() == null) {
					yield Outcome.failed();
				}
				existing.touch(now);
				cache.save(existing);
				yield Outcome.fresh(
						new GitHubRepositoryStats(ref.fullName(), existing.getStars(), existing.getForks(), now));
			}
			case NOT_FOUND -> {
				GitHubRepositoryCache row = existing != null ? existing
						: new GitHubRepositoryCache(key, null, null, null, now);
				if (existing != null) {
					row.replace(null, null, null, now);
				}
				cache.save(row);
				yield Outcome.unavailable();
			}
			case ERROR -> Outcome.failed();
		};
	}

	private static int toCacheInt(Long value) {
		if (value == null || value <= 0) {
			return 0;
		}
		return (int) Math.min(value, Integer.MAX_VALUE);
	}

	private enum OutcomeKind {

		FRESH, UNAVAILABLE, FAILED

	}

	private record Outcome(OutcomeKind kind, GitHubRepositoryStats stats) {

		static Outcome fresh(GitHubRepositoryStats stats) {
			return new Outcome(OutcomeKind.FRESH, stats);
		}

		static Outcome unavailable() {
			return new Outcome(OutcomeKind.UNAVAILABLE, null);
		}

		static Outcome failed() {
			return new Outcome(OutcomeKind.FAILED, null);
		}

	}

}
