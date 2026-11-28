import { Platform, type TextStyle } from "react-native";

const fontFamilyBase = Platform.select({
    ios: "System",
    android: "Roboto",
    default: "System",
});

export const typography = {
    fontFamily: fontFamilyBase,
    displayHero: {
        fontSize: 32,
        lineHeight: 38,
        fontWeight: "700",
        letterSpacing: -0.6,
        fontVariant: ["tabular-nums"],
    } satisfies TextStyle,
    pageTitle: {
        fontSize: 22,
        lineHeight: 28,
        fontWeight: "700",
        letterSpacing: -0.3,
    } satisfies TextStyle,
    sectionTitle: {
        fontSize: 17,
        lineHeight: 22,
        fontWeight: "700",
        letterSpacing: -0.2,
    } satisfies TextStyle,
    cardTitle: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: "600",
    } satisfies TextStyle,
    body: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: "400",
    } satisfies TextStyle,
    bodyMedium: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: "500",
    } satisfies TextStyle,
    caption: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: "500",
    } satisfies TextStyle,
    micro: {
        fontSize: 11,
        lineHeight: 14,
        fontWeight: "600",
        letterSpacing: 0.3,
    } satisfies TextStyle,
    metricValue: {
        fontSize: 20,
        lineHeight: 24,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
    } satisfies TextStyle,
} as const;
