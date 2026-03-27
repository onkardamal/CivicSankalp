import { Link, Stack } from "expo-router";
import { StyleSheet, Text, View, Pressable } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import colors, { shadows } from "@/constants/colors";

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "Not found", headerShown: true, headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.text }} />
      <View style={styles.container}>
        <View style={styles.card} accessibilityRole="summary">
          <MaterialCommunityIcons name="map-search-outline" size={48} color={colors.primary} />
          <Text style={styles.title}>This page isn&apos;t here</Text>
          <Text style={styles.subtitle}>
            The link may be wrong or the screen was removed. Head back to Home to keep exploring civic reports.
          </Text>
          <Link href="/(tabs)" asChild>
            <Pressable
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.92 }]}
              accessibilityRole="button"
              accessibilityLabel="Go to home"
            >
              <Text style={styles.primaryBtnText}>Go to Home</Text>
            </Pressable>
          </Link>
          <Link href="/(tabs)/report" asChild>
            <Pressable style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel="Report an issue">
              <Text style={styles.secondaryBtnText}>Report an issue</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.background,
  },
  card: {
    alignItems: "center",
    maxWidth: 360,
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 14,
    ...shadows.md,
  },
  title: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: colors.text,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    width: "100%",
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  secondaryBtn: {
    paddingVertical: 12,
    width: "100%",
    alignItems: "center",
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
});
