/* eslint-disable react-native/no-inline-styles */
import React, {useEffect, useRef, useState} from 'react';
import {
  View,
  StyleSheet,
  Animated,
  AccessibilityInfo,
  Text,
} from 'react-native';
import {companionColors} from '../theme/colors';
import {SessionState} from '../controllers/CompanionSessionController';

interface EyeOrbProps {
  state: SessionState;
  size?: number;
  showTextLabel?: boolean;
}

export const EyeOrb: React.FC<EyeOrbProps> = ({
  state,
  size = 56,
  showTextLabel = false,
}) => {
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pupilAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(1);
      pupilAnim.setValue(1);
      return;
    }

    let animation: Animated.CompositeAnimation | null = null;

    if (state === 'GENERATING') {
      // Subtle pulsing focus
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 0.95,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      animation.start();
    } else if (state === 'SPEAKING') {
      // Gentle dilation
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(pupilAnim, {
            toValue: 1.25,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(pupilAnim, {
            toValue: 0.85,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      );
      animation.start();
    } else {
      pulseAnim.setValue(1);
      pupilAnim.setValue(1);
    }

    return () => {
      animation?.stop();
    };
  }, [state, reduceMotion, pulseAnim, pupilAnim]);

  const getStatusLabel = () => {
    switch (state) {
      case 'IDLE':
        return 'Ready';
      case 'INITIALIZING':
        return 'Initializing';
      case 'READY':
        return 'Observing';
      case 'CAPTURING':
        return 'Capturing';
      case 'GENERATING':
        return 'Thinking';
      case 'SPEAKING':
        return 'Speaking';
      case 'COOLDOWN':
        return 'Observing';
      case 'PAUSED':
        return 'Paused';
      case 'ERROR':
        return 'Alert';
    }
  };

  const getOrbColor = () => {
    switch (state) {
      case 'ERROR':
        return companionColors.accentTerracotta;
      case 'PAUSED':
        return companionColors.textMuted;
      case 'SPEAKING':
        return companionColors.primary;
      case 'GENERATING':
        return companionColors.primary;
      default:
        return companionColors.primaryDark;
    }
  };

  const isClosed = state === 'PAUSED';

  return (
    <View
      style={styles.wrapper}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={`Companion Eye: ${getStatusLabel()}`}>
      <Animated.View
        style={[
          styles.outerRing,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: getOrbColor(),
            transform: [{scale: pulseAnim}],
          },
        ]}>
        <View
          style={[
            styles.sclera,
            {
              width: size * 0.8,
              height: isClosed ? size * 0.15 : size * 0.8,
              borderRadius: isClosed ? 4 : (size * 0.8) / 2,
              backgroundColor: isClosed
                ? companionColors.textMuted
                : companionColors.surface,
            },
          ]}>
          {!isClosed && (
            <Animated.View
              style={[
                styles.pupil,
                {
                  width: size * 0.38,
                  height: size * 0.38,
                  borderRadius: (size * 0.38) / 2,
                  backgroundColor: getOrbColor(),
                  transform: [{scale: pupilAnim}],
                },
              ]}>
              <View
                style={[
                  styles.catchlight,
                  {
                    width: size * 0.1,
                    height: size * 0.1,
                    borderRadius: (size * 0.1) / 2,
                  },
                ]}
              />
            </Animated.View>
          )}
        </View>
      </Animated.View>

      {showTextLabel && (
        <Text style={styles.statusLabelText}>{getStatusLabel()}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerRing: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  sclera: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pupil: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  catchlight: {
    backgroundColor: '#FFFFFF',
    position: 'absolute',
    top: '18%',
    right: '22%',
  },
  statusLabelText: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
    color: companionColors.textPrimary,
  },
});
