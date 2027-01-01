import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Point } from "../api";
import { getMapApps, isAppleDevice } from "../directions";
import { colors } from "../theme";

const IS_APPLE =
  Platform.OS === "ios" ||
  (Platform.OS === "web" &&
    typeof navigator !== "undefined" &&
    isAppleDevice(navigator.userAgent));

// Buttons that open driving directions to a point in a maps app
export function Directions({ to, label }: { to: Point; label: string }) {
  return (
    <View style={styles.row}>
      {getMapApps(to, IS_APPLE).map(({ name, url }) => (
        <Pressable
          key={name}
          role="link"
          aria-label={`${name === "Directions" ? "Directions" : `Directions in ${name}`} to ${label}`}
          onPress={() => void Linking.openURL(url)}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.arrow}>➜</Text>
          <Text style={styles.text}>{name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, marginVertical: 4 },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.black,
  },
  pressed: { opacity: 0.8 },
  arrow: { color: colors.yellow, fontSize: 15, fontWeight: "800" },
  text: { color: colors.white, fontSize: 15, fontWeight: "700" },
});
