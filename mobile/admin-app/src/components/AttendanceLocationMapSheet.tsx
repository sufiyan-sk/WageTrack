import { Ionicons } from "@expo/vector-icons";
import { Modal, Text, TouchableOpacity, View } from "react-native";

import type { AttendanceRosterItem } from "@/features/attendance/types";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceLocationMapSheetProps {
    visible: boolean;
    records: AttendanceRosterItem[];
    onClose: () => void;
}

export function AttendanceLocationMapSheet({ visible, onClose }: AttendanceLocationMapSheetProps) {
    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
                    <View className="flex-row items-center justify-between pb-3">
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Branch Attendance Overview
                        </Text>
                        <TouchableOpacity onPress={onClose}>
                            <Ionicons name="close" size={iconSizes.md} color={colors.textMain} />
                        </TouchableOpacity>
                    </View>
                    <Text style={[typography.body, { color: colors.textSecondary }]}>
                        GPS location capture will be enabled in a future stage.
                    </Text>
                </View>
            </View>
        </Modal>
    );
}
