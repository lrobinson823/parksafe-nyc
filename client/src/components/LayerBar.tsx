import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { FindKind, LayerKind } from "../api";
import { LAYER_ICONS, PARKING_ICON, SWAP_ICON, WEEK_ICON } from "../icons";
import { LAYERS } from "../layers";
import { colors } from "../theme";
import { Icon } from "./Icon";

interface LayerBarProps {
  wrap: boolean; // Several rows instead of one that scrolls sideways
  showRules: boolean;
  visibleLayers: ReadonlySet<LayerKind>;
  finder: FindKind | null;
  onToggleRules: () => void;
  onToggleFinder: (kind: FindKind) => void;
  onToggleLayer: (kind: LayerKind) => void;
}

export function LayerBar(props: LayerBarProps) {
  const { wrap, showRules, visibleLayers, finder } = props;
  const { onToggleRules, onToggleFinder, onToggleLayer } = props;
  const chips = (
    <>
      <Chip
        label="Parking rules"
        icon={PARKING_ICON}
        color={colors.restricted}
        on={showRules}
        onPress={onToggleRules}
      />
      <Chip
        label="Park for a week"
        icon={WEEK_ICON}
        color={colors.found}
        on={finder === "WEEK"}
        onPress={() => onToggleFinder("WEEK")}
      />
      <Chip
        label="Easy swaps"
        icon={SWAP_ICON}
        color={colors.found}
        on={finder === "SWAP"}
        onPress={() => onToggleFinder("SWAP")}
      />
      {LAYERS.toReversed().map(({ kind, label, color }) => (
        <Chip
          key={kind}
          label={label}
          icon={LAYER_ICONS[kind]}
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
  icon: string;
  color: string;
  on: boolean;
  onPress: () => void;
}

function Chip({ label, icon, color, on, onPress }: ChipProps) {
  return (
    <Pressable
      role="switch"
      aria-checked={on}
      aria-label={label}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Icon shape={icon} color={color} />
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
    paddingLeft: 7,
    paddingRight: 13,
    borderRadius: 19,
    backgroundColor: colors.white,
    boxShadow: "0 1px 5px rgba(0, 0, 0, 0.16)",
  },
  chipOn: { backgroundColor: colors.black },
  label: { color: colors.black, fontSize: 14, fontWeight: "600" },
  labelOn: { color: colors.white },
});
