export interface GradientStopConfig {
    colors: readonly [string, string, ...string[]];
    start: { x: number; y: number };
    end: { x: number; y: number };
}

export interface ThemeGradients {
    heroDeep: GradientStopConfig;
    heroVibrant: GradientStopConfig;
    primaryButton: GradientStopConfig;
    softLavenderHeader: GradientStopConfig;
}

export const lightGradients: ThemeGradients = {
    heroDeep: {
        colors: ["#261957", "#3B2880", "#6952D8"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    heroVibrant: {
        colors: ["#553CC7", "#6952D8", "#8973F0"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    primaryButton: {
        colors: ["#7660E4", "#5F46D0"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    softLavenderHeader: {
        colors: ["#EFEBFB", "#F7F7FA"],
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
    },
};

export const darkGradients: ThemeGradients = {
    heroDeep: {
        colors: ["#1A1142", "#2D1E6B", "#5B44C4"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    heroVibrant: {
        colors: ["#4A33B5", "#634BD6", "#7E69EE"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    primaryButton: {
        colors: ["#7E69EE", "#5F46D0"],
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    softLavenderHeader: {
        colors: ["#1A162D", "#0E0D15"],
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
    },
};

export const gradients: ThemeGradients = { ...lightGradients };

export function applyThemeGradients(isDark: boolean): ThemeGradients {
    Object.assign(gradients, isDark ? darkGradients : lightGradients);
    return gradients;
}
