import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchBackendHealth } from "@/lib/apiClient";
import { env } from "@/lib/env";

export default function InitializationScreen() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["system", "health"],
    queryFn: fetchBackendHealth,
  });

  return (
    <SafeAreaView className="flex-1 bg-surface-canvas px-5 pt-6">
      <View className="rounded-3xl bg-brand-700 p-6 shadow-sm">
        <Text className="text-xs font-semibold uppercase tracking-widest text-brand-100">
          WageTrack Admin
        </Text>
        <Text className="mt-2 text-2xl font-bold text-white">Environment Initialized</Text>
        <Text className="mt-1 text-sm text-brand-100">
          Expo Router, NativeWind, TanStack Query & TypeScript strict mode ready.
        </Text>
      </View>

      <View className="mt-5 rounded-2xl border border-surface-border bg-surface-card p-5">
        <Text className="text-sm font-semibold text-slate-900">Backend Connectivity</Text>
        <Text className="mt-1 text-xs text-slate-500">Target: {env.apiUrl}/health/</Text>

        <View className="mt-4">
          {isLoading ? (
            <View className="flex-row items-center gap-2">
              <ActivityIndicator size="small" color="#6342F5" />
              <Text className="text-sm text-slate-600">Checking backend health...</Text>
            </View>
          ) : isError ? (
            <Text className="text-sm font-medium text-rose-600">
              Unable to reach backend. Verify server is running and LAN IP is set in .env.
            </Text>
          ) : (
            <View className="gap-1">
              <Text className="text-sm font-semibold text-emerald-700">
                Status: {data?.status.toUpperCase()}
              </Text>
              <Text className="text-xs text-slate-600">
                PostgreSQL: {data?.services.database} · Redis: {data?.services.redis}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => void refetch()}
          disabled={isFetching}
          className="mt-5 items-center rounded-xl bg-brand-500 py-3 active:opacity-90"
        >
          <Text className="text-sm font-semibold text-white">
            {isFetching ? "Checking..." : "Re-check Backend Health"}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
