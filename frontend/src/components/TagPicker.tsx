import { useEffect, useState } from 'react'
import { searchTags } from '../api'
import type { Tag } from '../types'

type Props = {
  selected: Tag[]
  onChange: (tags: Tag[]) => void
  max?: number
}

function TagPicker({ selected, onChange, max = 5 }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Tag[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      const trimmed = query.trim()
      if (!trimmed) {
        setResults([])
        setLoading(false)
        setError(null)
        return
      }
      setLoading(true)
      setError(null)
      searchTags(trimmed, controller.signal)
        .then((tags) => {
          if (!controller.signal.aborted) setResults(tags)
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : 'Unable to search tags.')
            setResults([])
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 200)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [query])

  const selectedNames = new Set(selected.map((tag) => tag.name))
  const available = results.filter((tag) => !selectedNames.has(tag.name))
  const atLimit = selected.length >= max

  function addTag(tag: Tag) {
    if (atLimit || selectedNames.has(tag.name)) return
    onChange([...selected, tag])
    setQuery('')
  }

  function removeTag(name: string) {
    onChange(selected.filter((tag) => tag.name !== name))
  }

  const showResults = query.trim().length > 0

  return (
    <div className="tag-picker">
      {selected.length > 0 && (
        <div className="tag-selected">
          {selected.map((tag) => (
            <span className="tag" key={tag.name}>
              {tag.label}
              <button
                type="button"
                className="tag-remove"
                aria-label={`Remove ${tag.label}`}
                onClick={() => removeTag(tag.name)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search predefined tags (e.g. React, Python, machine learning)"
      />
      <span className="tag-hint">
        {selected.length}/{max} selected — pick tags from the predefined taxonomy library
      </span>

      {showResults && (
        <div className="tag-results">
          {loading && <p className="tag-message">Searching…</p>}
          {error && <p className="form-error">{error}</p>}
          {!loading && !error && available.length === 0 && (
            <p className="tag-message">No matching tags.</p>
          )}
          {!loading && !error && available.length > 0 && (
            <ul>
              {available.map((tag) => (
                <li key={tag.name}>
                  <button
                    type="button"
                    className="tag-option"
                    disabled={atLimit}
                    onClick={() => addTag(tag)}
                    title={tag.description ?? undefined}
                  >
                    <span>{tag.label}</span>
                    <span className="tag-facet">{tag.facet}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export default TagPicker
