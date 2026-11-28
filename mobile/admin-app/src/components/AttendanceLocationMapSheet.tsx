import { Ionicons } from "@expo/vector-icons";
import { Linking, Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";

import type { QuickAttendanceEmployee } from "@/features/attendance/types";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceLocationMapSheetProps {
    visible: boolean;
    records: QuickAttendanceEmployee[];
    onClose: () => void;
}

export function AttendanceLocationMapSheet({
    visible,
    records,
    onClose,
}: AttendanceLocationMapSheetProps) {
    const gpsRecords = records.filter((r) => r.location !== null);

    const openCoords = (lat: number, lng: number) => {
        void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    };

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
                            maxHeight: "75%",
                            paddingTop: 14,
                            paddingHorizontal: 20,
                            paddingBottom: 26,
                        },
                    ]}
                >
                    <View className="flex-row items-center justify-between pb-3">
                        <View className="flex-1">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Check-In Locations ({gpsRecords.length})
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Tap any pin to open coordinates in Google Maps
                            </Text>
                        </View>
                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Close locations list"
                            style={{
                                width: 38,
                                height: 38,
                                borderRadius: 19,
                                backgroundColor: colors.surfaceMuted,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Ionicons name="close" size={iconSizes.md} color={colors.textMain} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ gap: 10 }}
                    >
                        {gpsRecords.length === 0 ? (
                            <Text
                                style={[
                                    typography.body,
                                    { color: colors.textSecondary, paddingVertical: 16 },
                                ]}
                            >
                                No GPS check-in coordinates available for the current filter.
                            </Text>
                        ) : (
                            gpsRecords.map((item) => (
                                <TouchableOpacity
                                    key={item.id}
                                    onPress={() =>
                                        item.location &&
                                        openCoords(item.location.latitude, item.location.longitude)
                                    }
                                    activeOpacity={0.82}
                                    className="flex-row items-center justify-between p-3.5"
                                    style={{
                                        backgroundColor: colors.surfaceMuted,
                                        borderRadius: borderRadius.lg,
                                    }}
                                >
                                    <View className="flex-1 pr-3">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.textMain },
                                            ]}
                                        >
                                            {item.employeeName} · {item.branchName}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary, marginTop: 2 },
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {item.location?.addressLabel}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.primaryDark, marginTop: 3 },
                                            ]}
                                        >
                                            {item.location?.latitude.toFixed(5)},{" "}
                                            {item.location?.longitude.toFixed(5)} ·{" "}
                                            {item.location?.distanceFromBranchMeters}m from site
                                        </Text>
                                    </View>
                                    <View
                                        className="flex-row items-center gap-1 px-3 py-2"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Ionicons
                                            name="navigate-outline"
                                            size={iconSizes.xs}
                                            color={colors.primary}
                                        />
                                        <Text style={[typography.micro, { color: colors.primary }]}>
                                            Maps
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            ))
                        )}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}
