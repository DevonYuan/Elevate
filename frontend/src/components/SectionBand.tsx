import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { colors, fonts, layout } from '../theme'

type Props = {
  title: string
  subtitle?: string
}

function SectionBand({ title, subtitle }: Props) {
  const { width } = useWindowDimensions()
  const compact = width < 720
  const bandHeight = compact ? 190 : 250
  const titleSize = compact ? 40 : 60

  return (
    <View style={[styles.band, { height: bandHeight }]}>
      <View style={[styles.content, compact && styles.contentCompact]}>
        <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  band: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.sky,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.gutter,
    justifyContent: 'center',
  },
  contentCompact: {
    paddingHorizontal: 20,
  },
  title: {
    fontFamily: fonts.serif,
    fontWeight: '400',
    letterSpacing: -1.6,
    color: colors.ink,
  },
  subtitle: {
    marginTop: 10,
    maxWidth: 520,
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 22,
  },
})

export default SectionBand
