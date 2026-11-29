import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEYS = {
    access: "wagetrack_access_token",
    refresh: "wagetrack_refresh_token",
    onboarding: "wagetrack_onboarding_token",
    companyId: "wagetrack_active_company_id",
} as const;

async function setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(key, value);
        }
        return;
    }
    await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
        if (typeof localStorage !== "undefined") {
            return localStorage.getItem(key);
        }
        return null;
    }
    return SecureStore.getItemAsync(key);
}

async function removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
        if (typeof localStorage !== "undefined") {
            localStorage.removeItem(key);
        }
        return;
    }
    await SecureStore.deleteItemAsync(key);
}

export const tokenStorage = {
    async saveSessionTokens(access: string, refresh: string, companyId?: string | null) {
        await setItem(KEYS.access, access);
        await setItem(KEYS.refresh, refresh);
        await removeItem(KEYS.onboarding);
        if (companyId) {
            await setItem(KEYS.companyId, companyId);
        } else {
            await removeItem(KEYS.companyId);
        }
    },

    async saveOnboardingToken(token: string) {
        await setItem(KEYS.onboarding, token);
        await removeItem(KEYS.access);
        await removeItem(KEYS.refresh);
        await removeItem(KEYS.companyId);
    },

    async setActiveCompanyId(companyId: string) {
        await setItem(KEYS.companyId, companyId);
    },

    async getTokens() {
        const [access, refresh, onboarding, companyId] = await Promise.all([
            getItem(KEYS.access),
            getItem(KEYS.refresh),
            getItem(KEYS.onboarding),
            getItem(KEYS.companyId),
        ]);
        return { access, refresh, onboarding, companyId };
    },

    async clearAll() {
        await Promise.all([
            removeItem(KEYS.access),
            removeItem(KEYS.refresh),
            removeItem(KEYS.onboarding),
            removeItem(KEYS.companyId),
        ]);
    },
};
