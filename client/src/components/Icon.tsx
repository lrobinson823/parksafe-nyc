import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ICON_SIZE } from "../icons";
import { colors } from "../theme";

// A white picture on a colored circle, the same as the badges on the map
export function Icon({ shape, color, size = 24 }: { shape: string; color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size * 0.62} height={size * 0.62} viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}>
        <Path d={shape} fill={colors.white} />
      </Svg>
    </View>
  );
}
