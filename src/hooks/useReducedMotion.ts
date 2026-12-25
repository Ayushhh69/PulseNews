/**
 * Reports whether the person has asked the system for reduced motion.
 * AccessibilityInfo exists on iOS, Android and react-native-web (where it
 * reads the prefers-reduced-motion media query).
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => {
        if (mounted) {
          setReduced(Boolean(value));
        }
      })
      .catch(() => {
        /* keep the default */
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => setReduced(Boolean(value)),
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}
