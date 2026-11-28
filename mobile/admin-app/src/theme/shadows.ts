import { Platform, type ViewStyle } from "react-native";

export const shadows = {
    card: Platform.select<ViewStyle>({
        ios: {
            shadowColor: "#241B4D",
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.06,
            shadowRadius: 14,
        },
        android: {
            elevation: 2,
        },
        default: {
            shadowColor: "#241B4D",
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.06,
            shadowRadius: 12,
        },
    })!,
    hero: Platform.select<ViewStyle>({
        ios: {
            shadowColor: "#30245F",
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.24,
            shadowRadius: 20,
        },
        android: {
            elevation: 7,
        },
        default: {
            shadowColor: "#30245F",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.22,
            shadowRadius: 18,
        },
    })!,
    floating: Platform.select<ViewStyle>({
        ios: {
            shadowColor: "#6952D8",
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.28,
            shadowRadius: 16,
        },
        android: {
            elevation: 6,
        },
        default: {
            shadowColor: "#6952D8",
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.26,
            shadowRadius: 16,
        },
    })!,
} as const;
