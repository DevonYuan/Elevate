import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useTheme } from '../theme'

type Props = {
  disabled?: boolean
  onFiles: (files: File[]) => void
  onError?: (message: string) => void
  children: ReactNode
}

function ImageDropZone({ disabled = false, children }: Props) {
  const { colors } = useTheme()
  return (
    <View style={[styles.zone, { borderColor: colors.line, opacity: disabled ? 0.6 : 1 }]}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  zone: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 6,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
})

export default ImageDropZone
