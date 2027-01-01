import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useTheme } from '../theme'

type Props = {
  visible: boolean
  onClose: () => void
  children: ReactNode
  maxWidth?: number
  testID?: string
  backdropLabel?: string
  accessibilityViewIsModal?: boolean
}

/**
 * Minimal centered dialog matching the mockup's `dialog` styling. Closes on
 * backdrop press, Escape (handled by callers on web) and the native back button.
 */
function Dialog({
  visible,
  onClose,
  children,
  maxWidth = 560,
  testID,
  backdropLabel = 'Close dialog',
  accessibilityViewIsModal = true,
}: Props) {
  const { colors } = useTheme()
  const { width, height } = useWindowDimensions()
  const panelWidth = Math.max(280, Math.min(maxWidth, width - 32))
  const panelMaxHeight = Math.max(280, height - 96)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.backdrop }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={backdropLabel}
        />
        <View
          testID={testID}
          accessibilityViewIsModal={accessibilityViewIsModal}
          style={[
            styles.panel,
            {
              width: panelWidth,
              maxHeight: panelMaxHeight,
              backgroundColor: colors.surface,
              borderColor: colors.lineStrong,
            },
          ]}
        >
          {children}
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  panel: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
})

export default Dialog
