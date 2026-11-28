export const gradients = {
    heroDeep: {
        colors: ["#261957", "#3B2880", "#6952D8"] as const,
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    heroVibrant: {
        colors: ["#553CC7", "#6952D8", "#8973F0"] as const,
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    primaryButton: {
        colors: ["#7660E4", "#5F46D0"] as const,
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
    },
    softLavenderHeader: {
        colors: ["#EFEBFB", "#F7F7FA"] as const,
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
    },
} as const;
