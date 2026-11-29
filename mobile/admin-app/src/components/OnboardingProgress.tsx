import { Text, View } from "react-native";

import { borderRadius, colors, typography } from "@/theme";

export interface OnboardingProgressProps {
    currentStep: number;
    totalSteps?: number;
    stepTitle: string;
}

export function OnboardingProgress({
    currentStep,
    totalSteps = 4,
    stepTitle,
}: OnboardingProgressProps) {
    return (
        <View className="mb-4 gap-2">
            <View className="flex-row items-center justify-between">
                <Text style={[typography.micro, { color: colors.primary }]}>
                    STEP {currentStep} OF {totalSteps}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {stepTitle}
                </Text>
            </View>
            <View className="flex-row gap-1.5">
                {Array.from({ length: totalSteps }).map((_, index) => {
                    const active = index + 1 <= currentStep;
                    return (
                        <View
                            key={index}
                            style={{
                                flex: 1,
                                height: 6,
                                borderRadius: borderRadius.pill,
                                backgroundColor: active ? colors.primary : colors.primaryLavender,
                            }}
                        />
                    );
                })}
            </View>
        </View>
    );
}
