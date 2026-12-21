package com.elevate.backend.project;

public record TagResponse(String name, String label, String facet, String description, String source) {

	public static TagResponse from(Tag tag) {
		return new TagResponse(tag.getName(), tag.getLabel(), tag.getFacet(), tag.getDescription(), tag.getSource());
	}

}
