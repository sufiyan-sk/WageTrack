import { router } from "expo-router";

import type { BottomNavItem } from "@/components";

export type PreviewTabKey = "dashboard" | "directory" | "attendance" | "wages" | "payments";

export const PREVIEW_NAV_ITEMS: BottomNavItem[] = [
    {
        key: "dashboard",
        label: "Home",
        icon: "home-outline",
        activeIcon: "home",
    },
    {
        key: "directory",
        label: "Staff",
        icon: "people-outline",
        activeIcon: "people",
    },
    {
        key: "attendance",
        label: "Quick Mark",
        icon: "checkmark-done-outline",
        isCenterAction: true,
    },
    {
        key: "wages",
        label: "Wages",
        icon: "wallet-outline",
        activeIcon: "wallet",
    },
    {
        key: "payments",
        label: "Pay",
        icon: "card-outline",
        activeIcon: "card",
    },
];

export function navigateToPreviewTab(key: string): void {
    switch (key) {
        case "dashboard":
            router.replace("/");
            break;
        case "directory":
            router.replace("/directory");
            break;
        case "attendance":
            router.replace({ pathname: "/attendance", params: { mode: "quick" } });
            break;
        case "wages":
            router.replace("/wages");
            break;
        case "payments":
            router.replace("/payments");
            break;
        default:
            break;
    }
}
