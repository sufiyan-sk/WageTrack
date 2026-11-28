export const colors = {
    primary: "#6952D8",
    primaryDark: "#30245F",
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

    success: "#32B879",
    successSoft: "#E9F9F1",
    warning: "#F3B94D",
    warningSoft: "#FFF6E3",
    danger: "#E65C69",
    dangerSoft: "#FDECEF",
    info: "#4D8DF3",
    infoSoft: "#EAF2FF",

    haloOuter: "rgba(105, 82, 216, 0.08)",
    haloMiddle: "rgba(105, 82, 216, 0.16)",
    overlay: "rgba(32, 32, 42, 0.45)",
} as const;

export type ColorToken = keyof typeof colors;
