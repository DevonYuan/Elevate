import { Animated, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { BlurView } from 'expo-blur'
import BrandMark from './BrandMark'
import MistOverlay from './MistOverlay'
import FadeContent from './reactbits/FadeContent'
import { colors, fonts } from '../theme'

type Props = {
  onSignIn: () => void
  onExplore: () => void
  scrollY: Animated.Value
}

const HERO_IMAGE = require('../../assets/hero-mountains.jpg')

function LandingHero({ onSignIn, onExplore, scrollY }: Props) {
  const { width, height } = useWindowDimensions()
  const compact = width < 720
  const heroHeight = Math.max(compact ? 540 : 620, Math.round(height * (compact ? 0.86 : 0.9)))
  const headingSize = width < 420 ? 36 : compact ? 46 : width < 1080 ? 68 : 88

  const bgTranslateY = scrollY.interpolate({
    inputRange: [0, 700],
    outputRange: [0, 52],
    extrapolate: 'clamp',
  })
  const bgScale = scrollY.interpolate({
    inputRange: [0, 700],
    outputRange: [1, 1.08],
    extrapolate: 'clamp',
  })
  const copyTranslateY = scrollY.interpolate({
    inputRange: [0, 640],
    outputRange: [0, 110],
    extrapolate: 'clamp',
  })
  const copyOpacity = scrollY.interpolate({
    inputRange: [0, 460],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  })

  return (
    <View style={[styles.hero, compact && styles.heroCompact, { height: heroHeight }]}>
      <View style={styles.frame}>
        <Animated.View
          style={[
            styles.bgWrap,
            { transform: [{ translateY: bgTranslateY }, { scale: bgScale }] },
          ]}
        >
          <Image source={HERO_IMAGE} style={styles.bg} resizeMode="cover" accessibilityLabel="Painting of snow-covered mountains" />
        </Animated.View>

        <View style={styles.mistWrap}>
          <MistOverlay direction="vertical" strength={0.94} reach={0.66} />
        </View>

        <View style={[styles.brandWrap, compact && styles.brandWrapCompact]}>
          <BrandMark size={compact ? 26 : 32} />
        </View>

        <FadeContent
          delay={80}
          duration={900}
          distance={18}
          style={[styles.copyWrap, compact && styles.copyWrapCompact]}
        >
          <Animated.View
            style={[
              styles.copy,
              { transform: [{ translateY: copyTranslateY }], opacity: copyOpacity },
            ]}
          >
            <View style={styles.headlineBlock}>
              <Text
                style={[
                  styles.headline,
                  {
                    fontSize: headingSize,
                    lineHeight: headingSize * 0.98,
                    letterSpacing: headingSize * -0.034,
                  },
                ]}
              >
                A community of students,
              </Text>
              <Text
                style={[
                  styles.headline,
                  styles.headlineAccent,
                  {
                    fontSize: headingSize,
                    lineHeight: headingSize * 0.98,
                    letterSpacing: headingSize * -0.034,
                  },
                ]}
              >
                supporting one another.
              </Text>
            </View>

            <Text style={[styles.lede, compact && styles.ledeCompact]}>
              Share what you build, discover what others are creating, and help student projects
              reach more people.
            </Text>

            <View style={styles.pills}>
              <Pressable
                accessibilityRole="button"
                onPress={onSignIn}
                style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
              >
                <BlurView intensity={18} tint="light" style={StyleSheet.absoluteFill} />
                <Text style={styles.pillLabel}>Sign in with GitHub</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onExplore}
                style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
              >
                <BlurView intensity={18} tint="light" style={StyleSheet.absoluteFill} />
                <Text style={styles.pillLabel}>Explore student projects</Text>
              </Pressable>
            </View>
          </Animated.View>
        </FadeContent>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.sky,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 0,
  },
  heroCompact: {
    paddingHorizontal: 10,
    paddingTop: 10,
  },
  frame: {
    flex: 1,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.sky,
    position: 'relative',
  },
  bgWrap: {
    ...StyleSheet.absoluteFill,
  },
  bg: {
    width: '100%',
    height: '100%',
  },
  mistWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '68%',
  },
  brandWrap: {
    position: 'absolute',
    top: 28,
    left: 32,
    zIndex: 2,
  },
  brandWrapCompact: {
    top: 20,
    left: 20,
  },
  copyWrap: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 104,
    paddingBottom: 32,
  },
  copyWrapCompact: {
    paddingTop: 82,
  },
  copy: {
    alignItems: 'center',
    width: '100%',
    maxWidth: 1000,
  },
  headlineBlock: {
    alignItems: 'center',
  },
  headline: {
    fontFamily: fonts.serif,
    fontWeight: '400',
    color: colors.ink,
    textAlign: 'center',
  },
  headlineAccent: {
    fontStyle: 'italic',
    color: colors.pine,
  },
  lede: {
    marginTop: 24,
    maxWidth: 500,
    textAlign: 'center',
    color: '#304b4c',
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 26,
  },
  ledeCompact: {
    fontSize: 15,
    lineHeight: 24,
    marginTop: 18,
  },
  pills: {
    marginTop: 30,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 14,
  },
  pill: {
    height: 52,
    paddingHorizontal: 28,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.58)',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#1c3431',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 3,
  },
  pillPressed: {
    transform: [{ scale: 0.985 }],
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  pillLabel: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '600',
  },
})

export default LandingHero
