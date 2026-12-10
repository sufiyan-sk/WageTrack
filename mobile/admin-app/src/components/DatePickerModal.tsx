import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, Text, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, gradients, iconSizes, shadows, typography } from "@/theme";

export interface DatePickerModalProps {
    visible: boolean;
    value: string;
    title?: string | undefined;
    onSelect: (isoDate: string) => void;
    onClose: () => void;
    minimumDate?: string | undefined;
    maximumDate?: string | undefined;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_NAMES = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
] as const;
const SHORT_MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
] as const;

type PickerMode = "day" | "month" | "year";

export function isValidIsoDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    if (!y || !m || !d) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function getTodayIsoDate(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function formatReadableDate(isoDate: string, compact = false): string {
    if (!isValidIsoDate(isoDate)) return isoDate;
    const [y, m, d] = isoDate.split("-").map(Number);
    const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
    if (compact) {
        return dt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
        });
    }
    return dt.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function parseMonthParts(isoDate: string): { year: number; monthIndex: number } {
    const fallback = getTodayIsoDate();
    const source = isValidIsoDate(isoDate) ? isoDate : fallback;
    const [y, m] = source.split("-").map(Number);
    return {
        year: y ?? new Date().getFullYear(),
        monthIndex: (m ?? 1) - 1,
    };
}

export function DatePickerModal({
    visible,
    value,
    title = "Select Date",
    onSelect,
    onClose,
    minimumDate,
    maximumDate,
}: DatePickerModalProps) {
    const todayIso = getTodayIsoDate();
    const initial = parseMonthParts(value);

    const [viewYear, setViewYear] = useState(initial.year);
    const [viewMonthIndex, setViewMonthIndex] = useState(initial.monthIndex);
    const [yearPageStart, setYearPageStart] = useState(Math.floor(initial.year / 12) * 12);
    const [mode, setMode] = useState<PickerMode>("day");

    useEffect(() => {
        if (!visible) return;
        const next = parseMonthParts(value);
        setViewYear(next.year);
        setViewMonthIndex(next.monthIndex);
        setYearPageStart(Math.floor(next.year / 12) * 12);
        setMode("day");
    }, [visible, value]);

    const shiftMonth = (delta: number) => {
        const dt = new Date(viewYear, viewMonthIndex + delta, 1);
        setViewYear(dt.getFullYear());
        setViewMonthIndex(dt.getMonth());
    };

    const isDateDisabled = (iso: string): boolean => {
        if (minimumDate && iso < minimumDate) return true;
        if (maximumDate && iso > maximumDate) return true;
        return false;
    };

    const calendarRows = useMemo(() => {
        const firstWeekday = new Date(viewYear, viewMonthIndex, 1).getDay();
        const daysInMonth = new Date(viewYear, viewMonthIndex + 1, 0).getDate();
        const flat: ({ day: number; iso: string } | null)[] = [];

        for (let i = 0; i < firstWeekday; i++) {
            flat.push(null);
        }
        for (let day = 1; day <= daysInMonth; day++) {
            flat.push({
                day,
                iso: `${viewYear}-${String(viewMonthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
            });
        }
        while (flat.length % 7 !== 0) {
            flat.push(null);
        }

        const rows: ({ day: number; iso: string } | null)[][] = [];
        for (let i = 0; i < flat.length; i += 7) {
            rows.push(flat.slice(i, i + 7));
        }
        return rows;
    }, [viewYear, viewMonthIndex]);

    const todayDisabled = isDateDisabled(todayIso);
    const headerDisplayDate = isValidIsoDate(value)
        ? formatReadableDate(value)
        : formatReadableDate(todayIso);

    const years = useMemo(
        () => Array.from({ length: 12 }, (_, idx) => yearPageStart + idx),
        [yearPageStart],
    );

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
            statusBarTranslucent
        >
            <Pressable
                className="flex-1 items-center justify-center px-4"
                style={{ backgroundColor: colors.overlay }}
                onPress={onClose}
            >
                <Pressable
                    onPress={() => undefined}
                    style={[
                        shadows.hero,
                        {
                            width: "100%",
                            maxWidth: 380,
                            backgroundColor: colors.surface,
                            borderRadius: borderRadius.xl,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                            overflow: "hidden",
                        },
                    ]}
                >
                    {/* Hero Gradient Header */}
                    <LinearGradient
                        colors={[...gradients.heroVibrant.colors]}
                        start={gradients.heroVibrant.start}
                        end={gradients.heroVibrant.end}
                        style={{ paddingHorizontal: 18, paddingVertical: 16 }}
                    >
                        <View className="flex-row items-center justify-between gap-2">
                            <View className="flex-1">
                                <Text
                                    style={[
                                        typography.micro,
                                        {
                                            color: colors.textOnPrimaryMuted,
                                            textTransform: "uppercase",
                                        },
                                    ]}
                                >
                                    {title}
                                </Text>
                                <Text
                                    className="mt-1"
                                    numberOfLines={1}
                                    style={[
                                        typography.sectionTitle,
                                        { color: colors.textOnPrimary, fontSize: 19 },
                                    ]}
                                >
                                    {headerDisplayDate}
                                </Text>
                            </View>

                            {!todayDisabled ? (
                                <TouchableOpacity
                                    onPress={() => {
                                        onSelect(todayIso);
                                        onClose();
                                    }}
                                    activeOpacity={0.8}
                                    style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 6,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: "rgba(255, 255, 255, 0.2)",
                                        borderWidth: 1,
                                        borderColor: "rgba(255, 255, 255, 0.35)",
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textOnPrimary, fontWeight: "700" },
                                        ]}
                                    >
                                        Today
                                    </Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </LinearGradient>

                    <View style={{ padding: 14, gap: 10 }}>
                        {/* Month / Year Switcher Header */}
                        {mode === "day" ? (
                            <View className="flex-row items-center justify-between">
                                <TouchableOpacity
                                    onPress={() => shiftMonth(-1)}
                                    activeOpacity={0.75}
                                    accessibilityLabel="Previous month"
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-back"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setMode("month")}
                                    activeOpacity={0.75}
                                    className="flex-row items-center gap-1.5 px-3 py-1.5"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.primaryDark },
                                        ]}
                                    >
                                        {MONTH_NAMES[viewMonthIndex]} {viewYear}
                                    </Text>
                                    <Ionicons
                                        name="chevron-down"
                                        size={14}
                                        color={colors.primary}
                                    />
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => shiftMonth(1)}
                                    activeOpacity={0.75}
                                    accessibilityLabel="Next month"
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-forward"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>
                            </View>
                        ) : mode === "month" ? (
                            <View className="flex-row items-center justify-between">
                                <TouchableOpacity
                                    onPress={() => setViewYear((y) => y - 1)}
                                    activeOpacity={0.75}
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-back"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => {
                                        setYearPageStart(Math.floor(viewYear / 12) * 12);
                                        setMode("year");
                                    }}
                                    activeOpacity={0.75}
                                    className="flex-row items-center gap-1.5 px-3 py-1.5"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.primaryDark },
                                        ]}
                                    >
                                        {viewYear}
                                    </Text>
                                    <Ionicons
                                        name="chevron-down"
                                        size={14}
                                        color={colors.primary}
                                    />
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setViewYear((y) => y + 1)}
                                    activeOpacity={0.75}
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-forward"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <View className="flex-row items-center justify-between">
                                <TouchableOpacity
                                    onPress={() => setYearPageStart((y) => y - 12)}
                                    activeOpacity={0.75}
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-back"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>

                                <View
                                    className="px-3 py-1.5"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.primaryDark },
                                        ]}
                                    >
                                        {yearPageStart} – {yearPageStart + 11}
                                    </Text>
                                </View>

                                <TouchableOpacity
                                    onPress={() => setYearPageStart((y) => y + 12)}
                                    activeOpacity={0.75}
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-forward"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Calendar Body */}
                        {mode === "day" ? (
                            <View style={{ gap: 4 }}>
                                <View className="flex-row py-1">
                                    {WEEKDAYS.map((wd) => (
                                        <View key={wd} className="flex-1 items-center">
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                {wd}
                                            </Text>
                                        </View>
                                    ))}
                                </View>

                                {calendarRows.map((row, rowIdx) => (
                                    <View key={`row-${rowIdx}`} className="flex-row">
                                        {row.map((cell, colIdx) => {
                                            if (!cell) {
                                                return (
                                                    <View
                                                        key={`empty-${rowIdx}-${colIdx}`}
                                                        style={{ flex: 1, height: 40 }}
                                                    />
                                                );
                                            }
                                            const selected = cell.iso === value;
                                            const isToday = cell.iso === todayIso;
                                            const disabled = isDateDisabled(cell.iso);
                                            return (
                                                <TouchableOpacity
                                                    key={cell.iso}
                                                    disabled={disabled}
                                                    onPress={() => {
                                                        onSelect(cell.iso);
                                                        onClose();
                                                    }}
                                                    activeOpacity={0.75}
                                                    style={{
                                                        flex: 1,
                                                        height: 40,
                                                        marginHorizontal: 2,
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: selected
                                                            ? colors.primary
                                                            : isToday
                                                              ? colors.primarySoft
                                                              : "transparent",
                                                        borderWidth: isToday && !selected ? 1 : 0,
                                                        borderColor: colors.primaryLight,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.bodyMedium,
                                                            {
                                                                color: disabled
                                                                    ? colors.textMuted
                                                                    : selected
                                                                      ? colors.textOnPrimary
                                                                      : isToday
                                                                        ? colors.primary
                                                                        : colors.textMain,
                                                                fontWeight:
                                                                    selected || isToday
                                                                        ? "700"
                                                                        : "500",
                                                            },
                                                        ]}
                                                    >
                                                        {cell.day}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                ))}
                            </View>
                        ) : mode === "month" ? (
                            <View className="gap-2 py-2">
                                {[0, 3, 6, 9].map((startIdx) => (
                                    <View key={startIdx} className="flex-row gap-2">
                                        {SHORT_MONTHS.slice(startIdx, startIdx + 3).map(
                                            (monthLabel, offset) => {
                                                const idx = startIdx + offset;
                                                const active = idx === viewMonthIndex;
                                                return (
                                                    <TouchableOpacity
                                                        key={monthLabel}
                                                        onPress={() => {
                                                            setViewMonthIndex(idx);
                                                            setMode("day");
                                                        }}
                                                        activeOpacity={0.75}
                                                        className="flex-1 items-center py-3"
                                                        style={{
                                                            borderRadius: borderRadius.md,
                                                            backgroundColor: active
                                                                ? colors.primary
                                                                : colors.surfaceMuted,
                                                            borderWidth: 1,
                                                            borderColor: active
                                                                ? colors.primary
                                                                : colors.borderSubtle,
                                                        }}
                                                    >
                                                        <Text
                                                            style={[
                                                                typography.bodyMedium,
                                                                {
                                                                    color: active
                                                                        ? colors.textOnPrimary
                                                                        : colors.textMain,
                                                                    fontWeight: active
                                                                        ? "700"
                                                                        : "600",
                                                                },
                                                            ]}
                                                        >
                                                            {monthLabel}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            },
                                        )}
                                    </View>
                                ))}
                            </View>
                        ) : (
                            <View className="gap-2 py-2">
                                {[0, 3, 6, 9].map((startIdx) => (
                                    <View key={startIdx} className="flex-row gap-2">
                                        {years.slice(startIdx, startIdx + 3).map((yr) => {
                                            const active = yr === viewYear;
                                            return (
                                                <TouchableOpacity
                                                    key={yr}
                                                    onPress={() => {
                                                        setViewYear(yr);
                                                        setMode("month");
                                                    }}
                                                    activeOpacity={0.75}
                                                    className="flex-1 items-center py-3"
                                                    style={{
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: active
                                                            ? colors.primary
                                                            : colors.surfaceMuted,
                                                        borderWidth: 1,
                                                        borderColor: active
                                                            ? colors.primary
                                                            : colors.borderSubtle,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.bodyMedium,
                                                            {
                                                                color: active
                                                                    ? colors.textOnPrimary
                                                                    : colors.textMain,
                                                                fontWeight: active ? "700" : "600",
                                                            },
                                                        ]}
                                                    >
                                                        {yr}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                ))}
                            </View>
                        )}

                        {/* Footer */}
                        <View
                            className="flex-row items-center justify-between pt-2"
                            style={{
                                borderTopWidth: 1,
                                borderTopColor: colors.borderSubtle,
                            }}
                        >
                            {mode !== "day" ? (
                                <TouchableOpacity
                                    onPress={() => setMode("day")}
                                    className="px-3 py-1.5"
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.primary, fontWeight: "700" },
                                        ]}
                                    >
                                        Back to Calendar
                                    </Text>
                                </TouchableOpacity>
                            ) : (
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Tap any date to apply
                                </Text>
                            )}

                            <TouchableOpacity
                                onPress={onClose}
                                activeOpacity={0.75}
                                className="px-4 py-2"
                                style={{
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: colors.surfaceMuted,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textMain, fontWeight: "700" },
                                    ]}
                                >
                                    Close
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}
