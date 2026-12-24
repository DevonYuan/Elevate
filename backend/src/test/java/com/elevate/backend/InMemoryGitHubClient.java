package com.elevate.backend;

import com.elevate.backend.integration.GitHubClient;
import com.elevate.backend.integration.GitHubRepositoryRef;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Test double for {@link GitHubClient}. Each repository can be configured with a
 * single result or a sequence of results (the last result repeats).
 */
public class InMemoryGitHubClient implements GitHubClient {

	private final Map<String, Deque<FetchResult>> responses = new ConcurrentHashMap<>();

	private final Map<String, String> lastEtags = new ConcurrentHashMap<>();

	private final Map<String, StarStatus> starStatuses = new ConcurrentHashMap<>();

	private final Map<String, String> starStatusAccessTokens = new ConcurrentHashMap<>();

	private final Map<String, StarMutationStatus> starMutationResults = new ConcurrentHashMap<>();

	private final Map<String, String> starMutationAccessTokens = new ConcurrentHashMap<>();

	private final List<String> starMutations = new CopyOnWriteArrayList<>();

	private final Map<String, WatchStatus> watchStatuses = new ConcurrentHashMap<>();

	private final Map<String, String> watchStatusAccessTokens = new ConcurrentHashMap<>();

	private final Map<String, RepositoryAvailability> repositoryAvailabilities = new ConcurrentHashMap<>();

	private final Map<String, WatchMutationStatus> watchMutationResults = new ConcurrentHashMap<>();

	private final Map<String, String> watchMutationAccessTokens = new ConcurrentHashMap<>();

	private final List<String> watchMutations = new CopyOnWriteArrayList<>();

	private final List<String> requestedRepositories = new CopyOnWriteArrayList<>();

	private final AtomicInteger calls = new AtomicInteger();

	private final AtomicInteger starStatusCalls = new AtomicInteger();

	private final AtomicInteger starMutationCalls = new AtomicInteger();

	private final AtomicInteger watchStatusCalls = new AtomicInteger();

	private final AtomicInteger watchMutationCalls = new AtomicInteger();

	public void put(String repositoryFullName, FetchResult result) {
		putSequence(repositoryFullName, result);
	}

	public void putOk(String repositoryFullName, long stars, long forks, long watchers, String etag) {
		put(repositoryFullName, FetchResult.ok(stars, forks, watchers, etag));
	}

	public void putSequence(String repositoryFullName, FetchResult... results) {
		responses.put(key(repositoryFullName), new ArrayDeque<>(List.of(results)));
	}

	public void putStarStatus(String repositoryFullName, StarStatus status) {
		starStatuses.put(key(repositoryFullName), status);
	}

	public void putStarMutationResult(String repositoryFullName, StarMutationStatus result) {
		starMutationResults.put(key(repositoryFullName), result);
	}

	public void putWatchStatus(String repositoryFullName, WatchStatus status) {
		watchStatuses.put(key(repositoryFullName), status);
	}

	public void putWatchMutationResult(String repositoryFullName, WatchMutationStatus result) {
		watchMutationResults.put(key(repositoryFullName), result);
	}

	public void putRepositoryAvailability(String repositoryFullName, RepositoryAvailability availability) {
		repositoryAvailabilities.put(key(repositoryFullName), availability);
	}

	public void clear() {
		responses.clear();
		lastEtags.clear();
		starStatuses.clear();
		starStatusAccessTokens.clear();
		starMutationResults.clear();
		starMutationAccessTokens.clear();
		starMutations.clear();
		watchStatuses.clear();
		watchStatusAccessTokens.clear();
		repositoryAvailabilities.clear();
		watchMutationResults.clear();
		watchMutationAccessTokens.clear();
		watchMutations.clear();
		requestedRepositories.clear();
		calls.set(0);
		starStatusCalls.set(0);
		starMutationCalls.set(0);
		watchStatusCalls.set(0);
		watchMutationCalls.set(0);
	}

	public int calls() {
		return calls.get();
	}

	public int starStatusCalls() {
		return starStatusCalls.get();
	}

	public int starMutationCalls() {
		return starMutationCalls.get();
	}

	public int watchStatusCalls() {
		return watchStatusCalls.get();
	}

	public int watchMutationCalls() {
		return watchMutationCalls.get();
	}

	public String lastStarStatusAccessToken(String repositoryFullName) {
		return starStatusAccessTokens.get(key(repositoryFullName));
	}

	public String lastStarMutationAccessToken(String repositoryFullName) {
		return starMutationAccessTokens.get(key(repositoryFullName));
	}

	public List<String> starMutations() {
		return List.copyOf(starMutations);
	}

	public String lastWatchStatusAccessToken(String repositoryFullName) {
		return watchStatusAccessTokens.get(key(repositoryFullName));
	}

	public String lastWatchMutationAccessToken(String repositoryFullName) {
		return watchMutationAccessTokens.get(key(repositoryFullName));
	}

	public List<String> watchMutations() {
		return List.copyOf(watchMutations);
	}

	public String lastEtag(String repositoryFullName) {
		String etag = lastEtags.get(key(repositoryFullName));
		return etag == null || etag.isEmpty() ? null : etag;
	}

	public List<String> requestedRepositories() {
		return List.copyOf(requestedRepositories);
	}

	@Override
	public FetchResult fetchRepository(GitHubRepositoryRef reference, String etag) {
		calls.incrementAndGet();
		String key = reference.cacheKey();
		requestedRepositories.add(key);
		lastEtags.put(key, etag == null ? "" : etag);
		Deque<FetchResult> queue = responses.get(key);
		if (queue == null) {
			return FetchResult.notFound();
		}
		synchronized (queue) {
			return queue.size() > 1 ? queue.poll() : queue.peek();
		}
	}

	@Override
	public StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken) {
		starStatusCalls.incrementAndGet();
		String key = reference.cacheKey();
		starStatusAccessTokens.put(key, accessToken == null ? "" : accessToken);
		return starStatuses.getOrDefault(key, StarStatus.UNKNOWN);
	}

	@Override
	public StarMutationStatus updateStar(GitHubRepositoryRef reference, String accessToken, boolean starred) {
		starMutationCalls.incrementAndGet();
		String key = reference.cacheKey();
		starMutationAccessTokens.put(key, accessToken == null ? "" : accessToken);
		starMutations.add((starred ? "star:" : "unstar:") + key);
		StarMutationStatus configured = starMutationResults.get(key);
		if (configured != null) {
			return configured;
		}
		return starred ? StarMutationStatus.STARRED : StarMutationStatus.UNSTARRED;
	}

	@Override
	public RepositoryAvailability checkRepository(GitHubRepositoryRef reference) {
		return repositoryAvailabilities.getOrDefault(reference.cacheKey(), RepositoryAvailability.AVAILABLE);
	}

	@Override
	public WatchStatus fetchWatchStatus(GitHubRepositoryRef reference, String accessToken) {
		watchStatusCalls.incrementAndGet();
		String key = reference.cacheKey();
		watchStatusAccessTokens.put(key, accessToken == null ? "" : accessToken);
		return watchStatuses.getOrDefault(key, WatchStatus.UNKNOWN);
	}

	@Override
	public WatchMutationStatus updateWatch(GitHubRepositoryRef reference, String accessToken, boolean watching) {
		watchMutationCalls.incrementAndGet();
		String key = reference.cacheKey();
		watchMutationAccessTokens.put(key, accessToken == null ? "" : accessToken);
		watchMutations.add((watching ? "watch:" : "unwatch:") + key);
		WatchMutationStatus configured = watchMutationResults.get(key);
		if (configured != null) {
			return configured;
		}
		return watching ? WatchMutationStatus.WATCHING : WatchMutationStatus.NOT_WATCHING;
	}

	private static String key(String repositoryFullName) {
		return repositoryFullName.toLowerCase(Locale.ROOT);
	}

}
