import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Keyboard, Text, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, iconSizes, typography } from "@/theme";

import { DatePickerModal, formatReadableDate, isValidIsoDate } from "./DatePickerModal";

export interface DatePickerFieldProps {
    label?: string | undefined;
    value: string;
    onChange: (isoDate: string) => void;
    placeholder?: string | undefined;
    error?: string | undefined;
    helperText?: string | undefined;
    editable?: boolean | undefined;
    compact?: boolean | undefined;
    modalTitle?: string | undefined;
    minimumDate?: string | undefined;
    maximumDate?: string | undefined;
}

export function DatePickerField({
    label,
    value,
    onChange,
    placeholder = "Select date",
    error,
    helperText,
    editable = true,
    compact = false,
    modalTitle,
    minimumDate,
    maximumDate,
}: DatePickerFieldProps) {
    const [open, setOpen] = useState(false);
    const hasError = Boolean(error);
    const hasValidDate = isValidIsoDate(value);

    const displayValue = hasValidDate
        ? formatReadableDate(value, compact)
        : value.trim().length > 0
          ? value
          : placeholder;

    return (
        <View className="gap-1.5" style={{ width: "100%", minWidth: 0 }}>
            {label ? (
                <Text style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}>
                    {label}
                </Text>
            ) : null}

            <TouchableOpacity
                disabled={!editable}
                onPress={() => {
                    Keyboard.dismiss();
                    setOpen(true);
                }}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel={label ?? "Select date"}
                style={{
                    width: "100%",
                    minWidth: 0,
                    minHeight: 50,
                    paddingHorizontal: compact ? 10 : 14,
                    borderRadius: borderRadius.md,
                    backgroundColor: editable ? colors.surface : colors.surfaceMuted,
                    borderWidth: 1.5,
                    borderColor: hasError ? colors.danger : colors.borderDefault,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: compact ? 7 : 10,
                }}
            >
                <Ionicons
                    name="calendar-outline"
                    size={compact ? 17 : iconSizes.md}
                    color={hasError ? colors.danger : colors.primary}
                />

                <Text
                    numberOfLines={1}
                    style={[
                        typography.body,
                        {
                            flex: 1,
                            minWidth: 0,
                            fontSize: compact ? 13 : 14,
                            color: hasValidDate ? colors.textMain : colors.textMuted,
                            fontWeight: hasValidDate ? "600" : "400",
                        },
                    ]}
                >
                    {displayValue}
                </Text>

                {editable ? (
                    <Ionicons
                        name="chevron-down"
                        size={compact ? 15 : iconSizes.sm}
                        color={colors.textSecondary}
                    />
                ) : null}
            </TouchableOpacity>

            {error ? (
                <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>
            ) : helperText ? (
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {helperText}
                </Text>
            ) : null}

            <DatePickerModal
                visible={open}
                value={value}
                title={modalTitle ?? (label ? label.replace(/\s*\*$/, "") : "Select Date")}
                onSelect={onChange}
                onClose={() => setOpen(false)}
                {...(minimumDate ? { minimumDate } : {})}
                {...(maximumDate ? { maximumDate } : {})}
            />
        </View>
    );
}
