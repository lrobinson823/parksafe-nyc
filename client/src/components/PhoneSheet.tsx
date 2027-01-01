import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

import { colors } from "../theme";

const PEEK = 64; // How much of a slid-down panel stays on screen
const SWIPE = 30; // How far to drag before the panel changes size

// On phones, the bottom panel can slide down to a strip, so the map shows,
// and back up to change its options. A new panel opens at full size.
export function PhoneSheet({
  resetKey,
  children,
}: {
  resetKey: string;
  children: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const [isDown, setIsDown] = useState(false);
  const offset = useRef(new Animated.Value(0)).current;
  const state = useRef({ isDown, height });
  state.current = { isDown, height };

  const travel = Math.max(0, height - PEEK);
  const moveTo = (down: boolean) => {
    setIsDown(down);
    Animated.spring(offset, {
      toValue: down ? Math.max(0, state.current.height - PEEK) : 0,
      useNativeDriver: false,
      bounciness: 0,
      speed: 20,
    }).start();
  };

  useEffect(() => {
    setIsDown(false);
    offset.setValue(0);
  }, [resetKey, offset]);

  const drag = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, { dy }) => Math.abs(dy) > 4,
      onPanResponderMove: (_, { dy }) => {
        const { isDown, height } = state.current;
        const most = Math.max(0, height - PEEK);
        offset.setValue(Math.min(most, Math.max(0, (isDown ? most : 0) + dy)));
      },
      onPanResponderRelease: (_, { dy }) => {
        const { isDown } = state.current;
        if (Math.abs(dy) < 6)
          moveTo(!isDown); // A tap
        else if (dy > SWIPE) moveTo(true);
        else if (dy < -SWIPE) moveTo(false);
        else moveTo(isDown);
      },
      onPanResponderTerminate: () => moveTo(state.current.isDown),
    }),
  ).current;

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      style={[
        styles.sheet,
        { transform: [{ translateY: travel ? offset : 0 }] },
      ]}
    >
      {children}
      <View
        {...drag.panHandlers}
        role="button"
        aria-label={isDown ? "Show the whole panel" : "Slide the panel down"}
        style={[styles.grab, NO_SCROLL]}
      >
        <View style={styles.handle} />
      </View>
    </Animated.View>
  );
}

// On the web, dragging the strip mustn't scroll the page instead.
const NO_SCROLL = { touchAction: "none" } as unknown as ViewStyle;

const styles = StyleSheet.create({
  sheet: { flexShrink: 1 },
  // A strip along the top of the panel, clear of its close button.
  grab: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 56,
    height: 40,
    alignItems: "center",
    paddingTop: 7,
    paddingLeft: 56,
    cursor: "pointer",
    userSelect: "none",
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.gray,
    opacity: 0.35,
  },
});
