import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import MistOverlay from './MistOverlay'
import { colors, fonts, layout } from '../theme'

type Props = {
  title: string
  subtitle?: string
}

const BAND_IMAGE = require('../../assets/valley-mountains.jpg')

function PaintingBand({ title, subtitle }: Props) {
  const { width } = useWindowDimensions()
  const compact = width < 720
  const bandHeight = compact ? 230 : 320
  const titleSize = compact ? 42 : 64

  return (
    <View style={[styles.band, { height: bandHeight }]}>
      <Image
        source={BAND_IMAGE}
        style={styles.image}
        resizeMode="cover"
        accessibilityLabel="Painting of an alpine valley and peaks"
      />
      <MistOverlay direction="horizontal" strength={0.94} reach={0.82} />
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
    backgroundColor: colors.mist,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  image: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.gutter,
    justifyContent: 'center',
    paddingTop: 20,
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

export default PaintingBand
