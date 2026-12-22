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

	private final List<String> requestedRepositories = new CopyOnWriteArrayList<>();

	private final AtomicInteger calls = new AtomicInteger();

	public void put(String repositoryFullName, FetchResult result) {
		putSequence(repositoryFullName, result);
	}

	public void putOk(String repositoryFullName, long stars, long forks, String etag) {
		put(repositoryFullName, FetchResult.ok(stars, forks, etag));
	}

	public void putSequence(String repositoryFullName, FetchResult... results) {
		responses.put(key(repositoryFullName), new ArrayDeque<>(List.of(results)));
	}

	public void clear() {
		responses.clear();
		lastEtags.clear();
		requestedRepositories.clear();
		calls.set(0);
	}

	public int calls() {
		return calls.get();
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

	private static String key(String repositoryFullName) {
		return repositoryFullName.toLowerCase(Locale.ROOT);
	}

}
