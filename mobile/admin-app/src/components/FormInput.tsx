import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps } from "react";
import { Text, TextInput, TouchableOpacity, View, type KeyboardTypeOptions } from "react-native";

import { borderRadius, iconSizes, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface FormInputProps {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    prefixText?: string;
    icon?: IconName;
    error?: string;
    helperText?: string;
    keyboardType?: KeyboardTypeOptions;
    autoCapitalize?: "none" | "sentences" | "words" | "characters";
    autoComplete?: "email" | "password" | "tel" | "name" | "off";
    secureTextEntry?: boolean;
    multiline?: boolean;
    editable?: boolean;
    variant?: "outlined" | "filled";
}

export function FormInput({
    label,
    value,
    onChangeText,
    placeholder,
    prefixText,
    icon,
    error,
    helperText,
    keyboardType = "default",
    autoCapitalize = "sentences",
    autoComplete,
    secureTextEntry = false,
    multiline = false,
    editable = true,
    variant = "outlined",
}: FormInputProps) {
    const { colors } = useTheme();
    const [hidden, setHidden] = useState(secureTextEntry);
    const hasError = Boolean(error);

    const bgColor = !editable
        ? colors.surfaceMuted
        : variant === "filled"
          ? colors.surfaceMuted
          : colors.surface;

    const borderColor = hasError
        ? colors.danger
        : variant === "filled"
          ? colors.borderSubtle
          : colors.borderDefault;

    return (
        <View className="gap-1.5" style={{ width: "100%", minWidth: 0 }}>
            {label ? (
                <Text style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}>
                    {label}
                </Text>
            ) : null}

            <View
                className="flex-row items-center px-3.5"
                style={{
                    width: "100%",
                    minWidth: 0,
                    overflow: "hidden",
                    minHeight: multiline ? 88 : 50,
                    borderRadius: borderRadius.md,
                    backgroundColor: bgColor,
                    borderWidth: 1.5,
                    borderColor,
                    alignItems: multiline ? "flex-start" : "center",
                    paddingVertical: multiline ? 12 : 0,
                    gap: 10,
                }}
            >
                {icon ? (
                    <Ionicons
                        name={icon}
                        size={iconSizes.md}
                        color={hasError ? colors.danger : colors.textSecondary}
                    />
                ) : null}

                {prefixText ? (
                    <Text style={[typography.cardTitle, { color: colors.primaryDark }]}>
                        {prefixText}
                    </Text>
                ) : null}

                <TextInput
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor={colors.textMuted}
                    keyboardType={keyboardType}
                    autoCapitalize={autoCapitalize}
                    {...(autoComplete ? { autoComplete } : {})}
                    secureTextEntry={secureTextEntry ? hidden : false}
                    multiline={multiline}
                    editable={editable}
                    textAlignVertical={multiline ? "top" : "center"}
                    style={[
                        typography.body,
                        {
                            flex: 1,
                            flexShrink: 1,
                            minWidth: 0,
                            color: colors.textMain,
                            minHeight: multiline ? 64 : undefined,
                        },
                    ]}
                />

                {secureTextEntry ? (
                    <TouchableOpacity
                        onPress={() => setHidden((prev) => !prev)}
                        activeOpacity={0.7}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={hidden ? "Show password" : "Hide password"}
                    >
                        <Ionicons
                            name={hidden ? "eye-off-outline" : "eye-outline"}
                            size={iconSizes.md}
                            color={colors.textSecondary}
                        />
                    </TouchableOpacity>
                ) : null}
            </View>

            {hasError ? (
                <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>
            ) : helperText ? (
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {helperText}
                </Text>
            ) : null}
        </View>
    );
}
