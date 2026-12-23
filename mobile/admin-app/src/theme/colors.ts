export const lightColors = {
    primary: "#6952D8",
    primaryDark: "#30245F",
    primaryDeep: "#30245F",
    primaryMid: "#4D38A6",
    primaryLight: "#A99AF2",
    primarySoft: "#F2EFFE",
    primaryLavender: "#ECE7FE",

    background: "#F7F7FA",
    surface: "#FFFFFF",
    surfaceMuted: "#F4F3FC",
    surfaceTint: "#FAF9FE",

    textMain: "#20202A",
    textSecondary: "#8A8996",
    textMuted: "#B4B3C2",
    textOnPrimary: "#FFFFFF",
    textOnPrimaryMuted: "rgba(255, 255, 255, 0.78)",

    borderSubtle: "#ECEBF3",
    borderDefault: "#DEDCEB",
    primaryBorderSoft: "#DCD5FA",
    dangerBorderSoft: "#F5D2D6",

    success: "#32B879",
    successSoft: "#E9F9F1",
    successText: "#1B8A56",
    warning: "#F3B94D",
    warningSoft: "#FFF6E3",
    warningText: "#A87414",
    danger: "#E65C69",
    dangerSoft: "#FDECEF",
    dangerText: "#C23B48",
    info: "#4D8DF3",
    infoSoft: "#EAF2FF",
    infoText: "#2563C9",

    haloOuter: "rgba(105, 82, 216, 0.08)",
    haloMiddle: "rgba(105, 82, 216, 0.16)",
    overlay: "rgba(32, 32, 42, 0.45)",
} as const;

export type ThemeColors = {
    [K in keyof typeof lightColors]: string;
};

export const darkColors: ThemeColors = {
    primary: "#7E69EE",
    primaryDark: "#D6CEFF",
    primaryDeep: "#3E2E7D",
    primaryMid: "#6952D8",
    primaryLight: "#A99AF2",
    primarySoft: "#231D3D",
    primaryLavender: "#2C244E",

    background: "#0E0D15",
    surface: "#171622",
    surfaceMuted: "#1F1D2E",
    surfaceTint: "#1B1928",

    textMain: "#F3F2FA",
    textSecondary: "#A2A0B5",
    textMuted: "#6F6D85",
    textOnPrimary: "#FFFFFF",
    textOnPrimaryMuted: "rgba(255, 255, 255, 0.80)",

    borderSubtle: "#29263B",
    borderDefault: "#383452",
    primaryBorderSoft: "#3E346A",
    dangerBorderSoft: "#5E2B34",

    success: "#36C983",
    successSoft: "#132D23",
    successText: "#6AE0A3",
    warning: "#F5BE58",
    warningSoft: "#2F2513",
    warningText: "#FFD173",
    danger: "#EE6B78",
    dangerSoft: "#331920",
    dangerText: "#FF929D",
    info: "#619BFF",
    infoSoft: "#15253E",
    infoText: "#92BCFF",

    haloOuter: "rgba(126, 105, 238, 0.14)",
    haloMiddle: "rgba(126, 105, 238, 0.24)",
    overlay: "rgba(5, 4, 10, 0.72)",
};

export const colors: ThemeColors = { ...lightColors };

export function applyThemeColors(isDark: boolean): ThemeColors {
    Object.assign(colors, isDark ? darkColors : lightColors);
    return colors;
}

export type ColorToken = keyof ThemeColors;
