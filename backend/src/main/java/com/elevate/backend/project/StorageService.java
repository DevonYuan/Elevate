package com.elevate.backend.project;

public interface StorageService {

	void upload(String path, byte[] data, String contentType);

	void delete(String path);

	String publicUrl(String path);

}
