import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { colors } from '../theme'

type Props = {
  disabled?: boolean
  onFiles: (files: File[]) => void
  onError?: (message: string) => void
  children: ReactNode
}

function ImageDropZone({ disabled = false, children }: Props) {
  return <View style={[styles.zone, disabled && styles.disabled]}>{children}</View>
}

const styles = StyleSheet.create({
  zone: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabled: {
    opacity: 0.6,
  },
})

export default ImageDropZone
