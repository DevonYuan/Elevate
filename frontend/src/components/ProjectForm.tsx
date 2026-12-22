import { useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import Button from './Button'
import TagPicker from './TagPicker'
import { colors } from '../theme'
import type { Project, ProjectPayload, Tag } from '../types'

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
  const [selectedTags, setSelectedTags] = useState<Tag[]>(initial?.tags ?? [])
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit() {
    setError(null)

    if (!title.trim() || !description.trim()) {
      setError('Title and description are required.')
      return
    }
    if (!githubUrl.trim() && !instagramUrl.trim()) {
      setError('Add at least a GitHub repository link or an Instagram post link.')
      return
    }
    if (selectedTags.length < 1 || selectedTags.length > 5) {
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
        tags: selectedTags.map((tag) => tag.name),
      })
      if (!initial) {
        setTitle('')
        setDescription('')
        setGithubUrl('')
        setInstagramUrl('')
        setSelectedTags([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.heading}>{initial ? 'Edit project' : 'Share a project'}</Text>

      <View style={styles.field}>
        <Text style={styles.label}>Title</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          placeholder="e.g. Student Budget Tracker"
          placeholderTextColor={colors.placeholder}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Description</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          maxLength={2000}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          placeholder="What does your project do? Who is it for?"
          placeholderTextColor={colors.placeholder}
          style={[styles.input, styles.textarea]}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>GitHub repository URL</Text>
        <TextInput
          value={githubUrl}
          onChangeText={setGithubUrl}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://github.com/you/project"
          placeholderTextColor={colors.placeholder}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Instagram post URL</Text>
        <TextInput
          value={instagramUrl}
          onChangeText={setInstagramUrl}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://www.instagram.com/p/..."
          placeholderTextColor={colors.placeholder}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Tags</Text>
        <TagPicker selected={selectedTags} onChange={setSelectedTags} />
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.actions}>
        <Button
          label={submitting ? 'Saving…' : submitLabel}
          onPress={() => void handleSubmit()}
          disabled={submitting}
        />
        {onCancel && (
          <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={submitting} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  form: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: 22,
    gap: 14,
  },
  heading: {
    fontSize: 17.6,
    fontWeight: '600',
    color: colors.text,
  },
  field: {
    gap: 5,
  },
  label: {
    fontSize: 13.6,
    fontWeight: '500',
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  textarea: {
    minHeight: 110,
  },
  error: {
    color: colors.danger,
    fontSize: 14.4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
})

export default ProjectForm
