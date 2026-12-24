import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native'
import { colors, fonts } from '../theme'

type Props = {
  size?: number
  color?: string
  style?: StyleProp<TextStyle>
}

function BrandMark({ size = 28, color = colors.ink, style }: Props) {
  return (
    <Text
      accessibilityRole="header"
      style={[
        styles.mark,
        { fontSize: size, lineHeight: size * 1.05, color },
        style,
      ]}
    >
      ✳ Elevate
    </Text>
  )
}

const styles = StyleSheet.create({
  mark: {
    fontFamily: fonts.serif,
    fontWeight: '400',
    letterSpacing: -1.2,
  },
})

export default BrandMark
