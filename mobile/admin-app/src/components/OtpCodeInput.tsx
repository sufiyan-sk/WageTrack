import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";

import { borderRadius, colors, typography } from "@/theme";

export interface OtpCodeInputProps {
    value: string;
    onChange: (code: string) => void;
    length?: number;
    error?: string;
}

export function OtpCodeInput({ value, onChange, length = 6, error }: OtpCodeInputProps) {
    const inputRefs = useRef<(TextInput | null)[]>([]);
    const [focusedIndex, setFocusedIndex] = useState<number>(0);

    const digits = Array.from({ length }, (_, idx) => value[idx] ?? "");

    const handleChange = (text: string, index: number) => {
        const cleaned = text.replace(/\D/g, "");

        // Handle full-OTP paste
        if (cleaned.length > 1) {
            const pasted = cleaned.slice(0, length);
            onChange(pasted);
            const focusIdx = Math.min(pasted.length, length - 1);
            inputRefs.current[focusIdx]?.focus();
            return;
        }

        const chars = digits.slice();
        chars[index] = cleaned;
        const nextValue = chars.join("").slice(0, length);
        onChange(nextValue);

        if (cleaned && index < length - 1) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyPress = (key: string, index: number) => {
        if (key === "Backspace" && !digits[index] && index > 0) {
            const chars = digits.slice();
            chars[index - 1] = "";
            onChange(chars.join(""));
            inputRefs.current[index - 1]?.focus();
        }
    };

    return (
        <View className="gap-2">
            <View className="flex-row items-center justify-between gap-2">
                {digits.map((digit, index) => {
                    const isFocused = focusedIndex === index;
                    const hasValue = digit.length > 0;
                    return (
                        <TextInput
                            key={index}
                            ref={(el) => {
                                inputRefs.current[index] = el;
                            }}
                            value={digit}
                            onChangeText={(text) => handleChange(text, index)}
                            onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, index)}
                            onFocus={() => setFocusedIndex(index)}
                            keyboardType="number-pad"
                            textContentType="oneTimeCode"
                            maxLength={length}
                            accessibilityLabel={`OTP digit ${index + 1}`}
                            style={[
                                typography.pageTitle,
                                {
                                    flex: 1,
                                    height: 54,
                                    borderRadius: borderRadius.md,
                                    backgroundColor: hasValue
                                        ? colors.primarySoft
                                        : colors.surfaceMuted,
                                    borderWidth: 1.5,
                                    borderColor: error
                                        ? colors.danger
                                        : isFocused || hasValue
                                          ? colors.primary
                                          : colors.borderDefault,
                                    textAlign: "center",
                                    color: colors.primaryDark,
                                },
                            ]}
                        />
                    );
                })}
            </View>

            {error ? (
                <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>
            ) : null}
        </View>
    );
}
