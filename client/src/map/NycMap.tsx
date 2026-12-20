import { StyleSheet, Text, View } from "react-native";
import { colors } from "../theme";
import type { NycMapProps } from "./types";

// iPhone and Android. The real map there needs @maplibre/maplibre-react-native
// and a development build. Web uses NycMap.web.tsx.
export function NycMap(_props: NycMapProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>The map runs on the web for now. The phone version comes next.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  text: { color: colors.gray, fontSize: 16, textAlign: "center" },
});
