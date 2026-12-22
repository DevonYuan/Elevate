import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { colors } from '../theme'

type Variant = 'primary' | 'secondary' | 'ghost' | 'ghostDanger'

type Props = {
  label: string
  onPress: () => void
  variant?: Variant
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}

const variantStyles: Record<Variant, ViewStyle> = {
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  secondary: { backgroundColor: 'transparent', borderColor: colors.border },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent', paddingVertical: 6, paddingHorizontal: 10 },
  ghostDanger: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
}

const pressedStyles: Record<Variant, ViewStyle> = {
  primary: { backgroundColor: colors.accentHover, borderColor: colors.accentHover },
  secondary: { backgroundColor: colors.subtleBackground },
  ghost: { backgroundColor: colors.subtleBackground },
  ghostDanger: { backgroundColor: colors.subtleBackground },
}

const labelStyles: Record<Variant, { color: string }> = {
  primary: { color: '#ffffff' },
  secondary: { color: colors.text },
  ghost: { color: colors.text },
  ghostDanger: { color: colors.danger },
}

function Button({ label, onPress, variant = 'primary', disabled = false, style }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={(event) => {
        event.stopPropagation()
        onPress()
      }}
      style={({ pressed }) => [
        styles.base,
        variantStyles[variant],
        pressed && !disabled && pressedStyles[variant],
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.label, labelStyles[variant]]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  label: {
    fontSize: 15,
    fontWeight: '500',
  },
  disabled: {
    opacity: 0.6,
  },
})

export default Button
