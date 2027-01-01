import { type ComponentRef, useEffect, useEffectEvent, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { searchPlaces, type Destination, type Point } from "../api";
import { formatMiles } from "../format";
import { ICON_SIZE, SEARCH_ICON } from "../icons";
import { colors } from "../theme";

const TYPING_PAUSE_MS = 200; // Wait for a pause in typing before searching
const MIN_LETTERS = 2;

interface SearchBoxProps {
  destination: Destination | null;
  getNear: () => Point | undefined; // Closer places are listed first
  onSelect: (destination: Destination) => void;
  onClear: () => void;
}

// places: null = failed. near: where distances are measured from
type Results = { text: string; places: Destination[] | null; near?: Point };

export function SearchBox({ destination, getNear, onSelect, onClear }: SearchBoxProps) {
  const [text, setText] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const query = text.trim();
  const canSearch = isOpen && query.length >= MIN_LETTERS;

  // Only typing starts a search, not moving the map
  const search = useEffectEvent(async (value: string, signal: AbortSignal) => {
    const near = getNear();
    return { near, places: await searchPlaces(value, near, signal) };
  });

  useEffect(() => {
    if (!canSearch) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { near, places } = await search(query, request.signal);
        setResults({ text: query, places, near });
      } catch {
        if (!request.signal.aborted) setResults({ text: query, places: null });
      }
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [query, canSearch]);

  function select(place: Destination) {
    setText(place.name);
    setIsOpen(false);
    input.current?.blur();
    onSelect(place);
  }

  function clear() {
    setText("");
    setResults(null);
    setIsOpen(false);
    if (destination) onClear();
  }

  const places = results?.places ?? [];
  return (
    <View style={styles.container}>
      <View style={[styles.box, isFocused && styles.boxFocused]}>
        <Svg width={20} height={20} viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}>
          <Path d={SEARCH_ICON} fill={colors.gray} />
        </Svg>
        <TextInput
          ref={input}
          value={text}
          placeholder="Where are you going?"
          placeholderTextColor={colors.gray}
          aria-label="Search for a place or address"
          autoCorrect={false}
          returnKeyType="search"
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onChangeText={(value) => {
            setText(value);
            setIsOpen(true);
          }}
          onSubmitEditing={() => {
            // Enter takes the first result, but not one for an older text
            if (results?.text === query && places[0]) select(places[0]);
          }}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === "Escape") setIsOpen(false);
          }}
          style={styles.input}
        />
        {text !== "" && (
          <Pressable role="button" aria-label="Clear search" onPress={clear} style={styles.clear}>
            <Text style={styles.clearText}>×</Text>
          </Pressable>
        )}
      </View>
      {canSearch && results && (
        <View style={styles.results}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {places.map((place) => (
              <Pressable
                key={`${place.name},${place.latitude},${place.longitude}`}
                role="button"
                onPress={() => select(place)}
                style={styles.result}
              >
                <View style={styles.nameRow}>
                  <Text numberOfLines={1} style={styles.name}>
                    {place.name}
                  </Text>
                  {results.near && (
                    <Text style={styles.distance}>{formatMiles(results.near, place)}</Text>
                  )}
                </View>
                {place.area !== "" && (
                  <Text numberOfLines={2} style={styles.area}>
                    {place.area}
                  </Text>
                )}
              </Pressable>
            ))}
            {places.length === 0 && (
              <Text role="status" style={styles.message}>
                {results.places
                  ? "Nothing found. Try a name, a kind of place or an address."
                  : "Search isn't working right now. Try again in a moment."}
              </Text>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, zIndex: 1 },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    flexGrow: 1,
    paddingLeft: 12,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.white,
    boxShadow: "0 1px 6px rgba(0, 0, 0, 0.16)",
  },
  boxFocused: { borderColor: colors.black },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    color: colors.black,
    fontSize: 16,
    outlineStyle: "solid",
    outlineWidth: 0, // The whole box shows the focus instead
  },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  clearText: { color: colors.gray, fontSize: 24, lineHeight: 26 },
  results: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    maxHeight: 400,
    marginTop: 6,
    borderRadius: 14,
    backgroundColor: colors.white,
    boxShadow: "0 4px 24px rgba(0, 0, 0, 0.22)",
    overflow: "hidden",
  },
  result: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  nameRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  name: { flex: 1, color: colors.black, fontSize: 15, fontWeight: "600" },
  distance: { color: colors.gray, fontSize: 13, fontVariant: ["tabular-nums"] },
  area: { color: colors.gray, fontSize: 13 },
  message: { color: colors.gray, fontSize: 14, padding: 14 },
});
