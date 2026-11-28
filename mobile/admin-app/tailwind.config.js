/** @type {import('tailwindcss').Config} */
module.exports = {
    content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
    presets: [require("nativewind/preset")],
    theme: {
        extend: {
            colors: {
                primary: {
                    DEFAULT: "#6952D8",
                    dark: "#30245F",
                    mid: "#4D38A6",
                    light: "#A99AF2",
                    soft: "#F2EFFE",
                    lavender: "#ECE7FE",
                },
                surface: {
                    background: "#F7F7FA",
                    card: "#FFFFFF",
                    muted: "#F4F3FC",
                    border: "#ECEBF3",
                    borderStrong: "#DEDCEB",
                },
                ink: {
                    main: "#20202A",
                    secondary: "#8A8996",
                    muted: "#B4B3C2",
                },
                status: {
                    success: "#32B879",
                    successSoft: "#E9F9F1",
                    warning: "#F3B94D",
                    warningSoft: "#FFF6E3",
                    danger: "#E65C69",
                    dangerSoft: "#FDECEF",
                    info: "#4D8DF3",
                    infoSoft: "#EAF2FF",
                },
            },
        },
    },
    plugins: [],
};
