import { useState, type FormEvent } from 'react'
import type { Project, ProjectPayload } from '../types'

type Props = {
  initial?: Project
  submitLabel: string
  onSubmit: (payload: ProjectPayload) => Promise<void>
  onCancel?: () => void
}

function ProjectForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [githubUrl, setGithubUrl] = useState(initial?.githubUrl ?? '')
  const [instagramUrl, setInstagramUrl] = useState(initial?.instagramUrl ?? '')
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    const tagList = tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)

    if (!title.trim() || !description.trim()) {
      setError('Title and description are required.')
      return
    }
    if (!githubUrl.trim() && !instagramUrl.trim()) {
      setError('Add at least a GitHub repository link or an Instagram post link.')
      return
    }
    if (tagList.length < 1 || tagList.length > 5) {
      setError('Add between 1 and 5 tags.')
      return
    }

    setSubmitting(true)
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        githubUrl: githubUrl.trim() || null,
        instagramUrl: instagramUrl.trim() || null,
        tags: tagList,
      })
      if (!initial) {
        setTitle('')
        setDescription('')
        setGithubUrl('')
        setInstagramUrl('')
        setTags('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="project-form" onSubmit={handleSubmit}>
      <h3>{initial ? 'Edit project' : 'Share a project'}</h3>

      <label>
        Title
        <input
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={120}
          placeholder="e.g. Student Budget Tracker"
          required
        />
      </label>

      <label>
        Description
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="What does your project do? Who is it for?"
          required
        />
      </label>

      <label>
        GitHub repository URL
        <input
          type="url"
          value={githubUrl}
          onChange={(event) => setGithubUrl(event.target.value)}
          placeholder="https://github.com/you/project"
        />
      </label>

      <label>
        Instagram post URL
        <input
          type="url"
          value={instagramUrl}
          onChange={(event) => setInstagramUrl(event.target.value)}
          placeholder="https://www.instagram.com/p/..."
        />
      </label>

      <label>
        Tags (comma separated, 1–5)
        <input
          type="text"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="react, machine-learning, web"
        />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="button secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export default ProjectForm
