package com.elevate.backend.project;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/tags")
public class TagController {

	private final TagService tags;

	public TagController(TagService tags) {
		this.tags = tags;
	}

	@GetMapping
	public List<TagResponse> search(@RequestParam(defaultValue = "") String q,
			@RequestParam(defaultValue = "") String facet, @RequestParam(defaultValue = "20") int limit) {
		return tags.search(q, facet, limit);
	}

}
