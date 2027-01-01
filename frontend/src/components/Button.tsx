import { useMemo } from 'react'
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme'

type Variant = 'primary' | 'secondary' | 'ghost' | 'ghostDanger'

type Props = {
  label: string
  onPress: () => void
  variant?: Variant
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
  accessibilityLabel?: string
}

function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  style,
  testID,
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.label, labelTone[variant](colors)]}>{label}</Text>
    </Pressable>
  )
}

const labelTone: Record<Variant, (colors: ReturnType<typeof useTheme>['colors']) => { color: string }> = {
  primary: (colors) => ({ color: colors.onAccent }),
  secondary: (colors) => ({ color: colors.fg }),
  ghost: (colors) => ({ color: colors.fg }),
  ghostDanger: (colors) => ({ color: colors.danger }),
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    base: {
      alignSelf: 'flex-start',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 6,
      borderWidth: 1,
      paddingVertical: 8,
      paddingHorizontal: 12,
    },
    primary: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    secondary: {
      backgroundColor: 'transparent',
      borderColor: colors.lineStrong,
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    ghostDanger: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    pressed: {
      opacity: 0.82,
    },
    disabled: {
      opacity: 0.5,
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
    },
  })
}

export default Button
