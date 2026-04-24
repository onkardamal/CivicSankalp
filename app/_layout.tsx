import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, router, type ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { View, ActivityIndicator, Text, Pressable, StyleSheet } from "react-native";
import Constants from "expo-constants";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useFonts, Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { ErrorBoundary as AppCrashBoundary } from "@/components/ErrorBoundary";
import { API_BASE_URL, queryClient } from "@/lib/query-client";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import colors from "@/constants/colors";
import { logAppError } from "@/lib/logger";

SplashScreen.preventAutoHideAsync();

/** Expo Router catches render errors in this layout’s routes and shows this UI. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    logAppError("route_error_boundary", error);
  }, [error]);

  return (
    <View style={routeErrStyles.wrap} accessibilityRole="alert">
      <Text style={routeErrStyles.emoji} accessible={false}>
        ⚠️
      </Text>
      <Text style={routeErrStyles.title}>Something went wrong</Text>
      <Text style={routeErrStyles.body}>
        {__DEV__ ? error.message : "Please try again. If the problem continues, restart the app."}
      </Text>
      <Pressable
        onPress={retry}
        style={({ pressed }) => [routeErrStyles.btn, pressed && { opacity: 0.9 }]}
        accessibilityRole="button"
        accessibilityLabel="Try again"
      >
        <Text style={routeErrStyles.btnText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const routeErrStyles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 12,
  },
  emoji: { fontSize: 40, marginBottom: 4 },
  title: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    color: colors.text,
    textAlign: "center",
  },
  body: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    maxWidth: 320,
  },
  btn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
  },
  btnText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
});

function RootNavigator() {
  const { isLoading, isOnboarded } = useAuth();

  useEffect(() => {
    if (!isLoading && !isOnboarded) {
      router.replace('/onboarding');
    }
  }, [isLoading, isOnboarded]);

  useEffect(() => {
    if (Constants.appOwnership === "expo") {
      return;
    }

    let cancelled = false;
    let sub: { remove: () => void } | undefined;

    import("expo-notifications")
      .then((Notifications) => {
        if (cancelled) return;

        const navigateFromNotification = (
          response: import("expo-notifications").NotificationResponse | null | undefined,
        ) => {
          const reportId = response?.notification?.request?.content?.data?.reportId;
          if (typeof reportId === "string" && reportId.trim().length > 0) {
            router.push({ pathname: "/report/[id]", params: { id: reportId } });
          }
        };

        Notifications.getLastNotificationResponseAsync()
          .then(navigateFromNotification)
          .catch(() => {});

        sub = Notifications.addNotificationResponseReceivedListener((response) => {
          navigateFromNotification(response);
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, []);

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerBackTitle: "Back" }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen
        name="report/[id]"
        options={{
          title: "Report Details",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: 'Inter_600SemiBold' },
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    console.log("📱 [DIAGNOSTIC] App Booted. Active API URL:", API_BASE_URL);
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppCrashBoundary
      onError={(err, stack) => {
        logAppError("react_error_boundary", err, stack);
      }}
    >
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <KeyboardProvider>
            <AuthProvider>
              <RootNavigator />
            </AuthProvider>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </AppCrashBoundary>
  );
}
