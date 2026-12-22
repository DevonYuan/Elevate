package com.elevate.backend;

import com.elevate.backend.project.StorageService;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class InMemoryStorageService implements StorageService {

	private final Map<String, byte[]> objects = new ConcurrentHashMap<>();

	@Override
	public void upload(String path, byte[] data, String contentType) {
		objects.put(path, data);
	}

	@Override
	public void delete(String path) {
		objects.remove(path);
	}

	@Override
	public String publicUrl(String path) {
		return "https://storage.test/" + path;
	}

	public boolean exists(String path) {
		return objects.containsKey(path);
	}

	public int count() {
		return objects.size();
	}

}
