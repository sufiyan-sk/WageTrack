import * as SecureStore from "expo-secure-store";
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from "react";
import { Platform, useColorScheme } from "react-native";

import type { ThemeMode } from "@/features/auth/types";

import { applyThemeColors, darkColors, lightColors, type ThemeColors } from "./colors";
import { applyThemeGradients, darkGradients, lightGradients, type ThemeGradients } from "./gradients";

const THEME_STORAGE_KEY = "wagetrack_theme_mode";

async function readStoredThemeMode(): Promise<ThemeMode | null> {
    try {
        let raw: string | null = null;
        if (Platform.OS === "web") {
            raw = typeof localStorage !== "undefined" ? localStorage.getItem(THEME_STORAGE_KEY) : null;
        } else {
            raw = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
        }
        if (raw === "LIGHT" || raw === "DARK" || raw === "SYSTEM") {
            return raw;
        }
        return null;
    } catch {
        return null;
    }
}

async function writeStoredThemeMode(mode: ThemeMode): Promise<void> {
    try {
        if (Platform.OS === "web") {
            if (typeof localStorage !== "undefined") {
                localStorage.setItem(THEME_STORAGE_KEY, mode);
            }
            return;
        }
        await SecureStore.setItemAsync(THEME_STORAGE_KEY, mode);
    } catch {
        // Non-fatal local storage fallback
    }
}

interface ThemeContextValue {
    themeMode: ThemeMode;
    isDark: boolean;
    colors: ThemeColors;
    gradients: ThemeGradients;
    setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
    themeMode: "LIGHT",
    isDark: false,
    colors: lightColors,
    gradients: lightGradients,
    setThemeMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
    const systemScheme = useColorScheme();
    const [themeMode, setThemeModeState] = useState<ThemeMode>("LIGHT");

    useEffect(() => {
        let mounted = true;
        void readStoredThemeMode().then((stored) => {
            if (mounted && stored) {
                setThemeModeState(stored);
            }
        });
        return () => {
            mounted = false;
        };
    }, []);

    const isDark =
        themeMode === "DARK" || (themeMode === "SYSTEM" && systemScheme === "dark");

    // Mutate singleton tokens synchronously before child render so direct `colors.*` imports also stay accurate
    applyThemeColors(isDark);
    applyThemeGradients(isDark);

    const setThemeMode = useCallback((mode: ThemeMode) => {
        setThemeModeState(mode);
        void writeStoredThemeMode(mode);
    }, []);

    const value = useMemo<ThemeContextValue>(
        () => ({
            themeMode,
            isDark,
            colors: isDark ? darkColors : { ...lightColors },
            gradients: isDark ? darkGradients : lightGradients,
            setThemeMode,
        }),
        [themeMode, isDark, setThemeMode],
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
    return useContext(ThemeContext);
}
