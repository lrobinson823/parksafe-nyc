import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { LayerKind } from "../api";
import { LAYERS } from "../layers";
import { colors } from "../theme";

interface LayerBarProps {
  wrap: boolean; // Several rows instead of one that scrolls sideways
  showSigns: boolean;
  visibleLayers: ReadonlySet<LayerKind>;
  onToggleSigns: () => void;
  onToggleLayer: (kind: LayerKind) => void;
}

export function LayerBar(props: LayerBarProps) {
  const { wrap, showSigns, visibleLayers, onToggleSigns, onToggleLayer } = props;
  const chips = (
    <>
      <Chip label="Parking signs" color={colors.restricted} on={showSigns} onPress={onToggleSigns} />
      {LAYERS.toReversed().map(({ kind, label, color }) => (
        <Chip
          key={kind}
          label={label}
          color={color}
          on={visibleLayers.has(kind)}
          onPress={() => onToggleLayer(kind)}
        />
      ))}
    </>
  );
  if (wrap) return <View style={[styles.content, styles.wrap]}>{chips}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
    >
      {chips}
    </ScrollView>
  );
}

interface ChipProps {
  label: string;
  color: string;
  on: boolean;
  onPress: () => void;
}

function Chip({ label, color, on, onPress }: ChipProps) {
  return (
    <Pressable
      role="switch"
      aria-checked={on}
      aria-label={label}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, on && styles.labelOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0 },
  content: { gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", pointerEvents: "box-none" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 19,
    backgroundColor: colors.white,
    boxShadow: "0 1px 5px rgba(0, 0, 0, 0.16)",
  },
  chipOn: { backgroundColor: colors.black },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: colors.white },
  label: { color: colors.black, fontSize: 14, fontWeight: "600" },
  labelOn: { color: colors.white },
});
