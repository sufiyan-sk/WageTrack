import { Ionicons } from "@expo/vector-icons";
import { Modal, Text, TouchableOpacity, View } from "react-native";

import type { AttendanceRosterItem } from "@/features/attendance/types";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceDetailSheetProps {
    employee: AttendanceRosterItem | null;
    isUpdating: boolean;
    onClose: () => void;
}

export function AttendanceDetailSheet({ employee, onClose }: AttendanceDetailSheetProps) {
    if (!employee) return null;

    return (
        <Modal
            visible={Boolean(employee)}
            transparent
            animationType="slide"
            onRequestClose={onClose}
        >
            <View className="flex-1 justify-end" style={{ backgroundColor: colors.overlay }}>
                <View
                    style={[
                        shadows.hero,
                        {
                            backgroundColor: colors.surface,
                            borderTopLeftRadius: borderRadius.xxl,
                            borderTopRightRadius: borderRadius.xxl,
                            padding: 20,
                        },
                    ]}
                >
                    <View className="flex-row items-center justify-between">
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            {employee.employee_name}
                        </Text>
                        <TouchableOpacity onPress={onClose}>
                            <Ionicons name="close" size={iconSizes.md} color={colors.textMain} />
                        </TouchableOpacity>
                    </View>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 6 }]}
                    >
                        {employee.employee_code} · {employee.branch_name}
                    </Text>
                </View>
            </View>
        </Modal>
    );
}
