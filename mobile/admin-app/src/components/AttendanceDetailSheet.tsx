import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Linking, Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { FormInput } from "./FormInput";
import { PrimaryButton } from "./PrimaryButton";
import { StatusBadge, type BadgeTone } from "./StatusBadge";
import type {
    AttendanceSource,
    AttendanceStatus,
    QuickAttendanceEmployee,
} from "@/features/attendance/types";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceDetailSheetProps {
    employee: QuickAttendanceEmployee | null;
    isUpdating: boolean;
    onClose: () => void;
    onUpdateStatus: (
        employeeId: string,
        status: AttendanceStatus,
        reason?: string | undefined,
    ) => void;
}

const SOURCE_LABELS: Record<AttendanceSource, { label: string; tone: BadgeTone }> = {
    MANUAL: { label: "Source: Manual", tone: "primary" },
    GPS: { label: "Source: GPS", tone: "success" },
    BIOMETRIC: { label: "Source: Biometric", tone: "info" },
};

const STATUS_OPTIONS: { key: AttendanceStatus; label: string; color: string; bg: string }[] = [
    { key: "PRESENT", label: "Present", color: "#1B8A56", bg: colors.successSoft },
    { key: "HALF_DAY", label: "Half Day", color: "#A87414", bg: colors.warningSoft },
    { key: "ABSENT", label: "Absent", color: "#C23B48", bg: colors.dangerSoft },
    { key: "LEAVE", label: "Leave", color: "#2563C9", bg: colors.infoSoft },
];

export function AttendanceDetailSheet({
    employee,
    isUpdating,
    onClose,
    onUpdateStatus,
}: AttendanceDetailSheetProps) {
    const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus>("PRESENT");
    const [reason, setReason] = useState("");
    const [reasonError, setReasonError] = useState<string | undefined>(undefined);

    useEffect(() => {
        if (employee) {
            setSelectedStatus(employee.status === "UNMARKED" ? "PRESENT" : employee.status);
            setReason("");
            setReasonError(undefined);
        }
    }, [employee]);

    if (!employee) return null;

    const isCorrection = employee.status !== "UNMARKED" && selectedStatus !== employee.status;
    const sourceMeta = employee.source ? SOURCE_LABELS[employee.source] : null;

    const handleOpenMaps = () => {
        if (!employee.location) return;
        const { latitude, longitude } = employee.location;
        const url = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
        void Linking.openURL(url);
    };

    const handleSaveStatus = () => {
        if (isCorrection && reason.trim().length === 0) {
            setReasonError("Please enter a reason for correcting existing attendance.");
            return;
        }
        setReasonError(undefined);
        onUpdateStatus(employee.id, selectedStatus, reason.trim() || undefined);
    };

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
                            maxHeight: "88%",
                            paddingTop: 12,
                        },
                    ]}
                >
                    <View
                        className="self-center"
                        style={{
                            width: 44,
                            height: 4,
                            borderRadius: borderRadius.pill,
                            backgroundColor: colors.borderDefault,
                            marginBottom: 10,
                        }}
                    />

                    <ScrollView
                        contentContainerStyle={{
                            paddingHorizontal: 20,
                            paddingBottom: 28,
                            gap: 16,
                        }}
                        showsVerticalScrollIndicator={false}
                    >
                        {/* Header */}
                        <View className="flex-row items-center justify-between gap-3">
                            <View className="flex-1 flex-row items-center gap-3">
                                <EmployeeAvatar name={employee.employeeName} size="lg" />
                                <View className="flex-1">
                                    <Text
                                        style={[
                                            typography.sectionTitle,
                                            { color: colors.textMain },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {employee.employeeName}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary, marginTop: 2 },
                                        ]}
                                    >
                                        {employee.employeeCode} · {employee.branchName} ·{" "}
                                        {employee.shiftName}
                                    </Text>
                                </View>
                            </View>

                            <TouchableOpacity
                                onPress={onClose}
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Close attendance details"
                                style={{
                                    width: 38,
                                    height: 38,
                                    borderRadius: 19,
                                    backgroundColor: colors.surfaceMuted,
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        {/* Source & Admin Metadata */}
                        <View className="flex-row flex-wrap items-center gap-2">
                            {sourceMeta ? (
                                <StatusBadge label={sourceMeta.label} tone={sourceMeta.tone} />
                            ) : (
                                <StatusBadge label="Source: Not Marked" tone="neutral" />
                            )}
                            {employee.markedByAdmin ? (
                                <StatusBadge
                                    label={`By ${employee.markedByAdmin}`}
                                    tone="neutral"
                                    showDot={false}
                                />
                            ) : null}
                        </View>

                        {/* Check-In / Check-Out / Worked Hours */}
                        <View
                            className="flex-row justify-between p-3.5"
                            style={{
                                backgroundColor: colors.surfaceMuted,
                                borderRadius: borderRadius.lg,
                            }}
                        >
                            <View className="flex-1">
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    CHECK-IN
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: colors.textMain, marginTop: 3 },
                                    ]}
                                >
                                    {employee.checkInTime ?? "--:--"}
                                </Text>
                            </View>
                            <View className="flex-1">
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    CHECK-OUT
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: colors.textMain, marginTop: 3 },
                                    ]}
                                >
                                    {employee.checkOutTime ?? "--:--"}
                                </Text>
                            </View>
                            <View className="flex-1 items-end">
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    WORKED HOURS
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: colors.primaryDark, marginTop: 3 },
                                    ]}
                                >
                                    {employee.workedHoursLabel}
                                </Text>
                            </View>
                        </View>

                        {/* GPS Coordinates & Google Maps Link */}
                        <View
                            className="p-3.5"
                            style={{
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.lg,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            }}
                        >
                            <View className="flex-row items-center justify-between">
                                <View className="flex-row items-center gap-1.5">
                                    <Ionicons
                                        name="location"
                                        size={iconSizes.sm}
                                        color={colors.primary}
                                    />
                                    <Text
                                        style={[typography.cardTitle, { color: colors.textMain }]}
                                    >
                                        GPS Location
                                    </Text>
                                </View>
                                {employee.location ? (
                                    <TouchableOpacity
                                        onPress={handleOpenMaps}
                                        activeOpacity={0.78}
                                        accessibilityRole="link"
                                        accessibilityLabel="Open location in Google Maps"
                                        className="flex-row items-center gap-1 px-3 py-1.5"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Ionicons
                                            name="map-outline"
                                            size={iconSizes.xs}
                                            color={colors.primary}
                                        />
                                        <Text style={[typography.micro, { color: colors.primary }]}>
                                            Open in Google Maps
                                        </Text>
                                    </TouchableOpacity>
                                ) : null}
                            </View>

                            {employee.location ? (
                                <View className="mt-2 gap-1">
                                    <Text
                                        style={[typography.bodyMedium, { color: colors.textMain }]}
                                    >
                                        {employee.location.latitude.toFixed(6)},{" "}
                                        {employee.location.longitude.toFixed(6)}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {employee.location.addressLabel} ·{" "}
                                        {employee.location.distanceFromBranchMeters}m from branch (±
                                        {employee.location.accuracyMeters}m)
                                    </Text>
                                </View>
                            ) : (
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginTop: 6 },
                                    ]}
                                >
                                    No GPS coordinates captured for this record.
                                </Text>
                            )}
                        </View>

                        {/* Quick Update / Correction Controls */}
                        <View
                            className="gap-3 p-3.5"
                            style={{
                                backgroundColor: colors.surfaceTint,
                                borderRadius: borderRadius.lg,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            }}
                        >
                            <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                Update / Correct Attendance
                            </Text>
                            <View className="flex-row flex-wrap gap-2">
                                {STATUS_OPTIONS.map((opt) => {
                                    const active = selectedStatus === opt.key;
                                    return (
                                        <TouchableOpacity
                                            key={opt.key}
                                            onPress={() => setSelectedStatus(opt.key)}
                                            activeOpacity={0.8}
                                            style={{
                                                minWidth: "47%",
                                                flexGrow: 1,
                                                minHeight: 40,
                                                borderRadius: borderRadius.md,
                                                backgroundColor: active ? opt.bg : colors.surface,
                                                borderWidth: 1.5,
                                                borderColor: active
                                                    ? opt.color
                                                    : colors.borderSubtle,
                                                alignItems: "center",
                                                justifyContent: "center",
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color: active
                                                            ? opt.color
                                                            : colors.textSecondary,
                                                        fontWeight: active ? "700" : "500",
                                                    },
                                                ]}
                                            >
                                                {opt.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            {isCorrection ? (
                                <FormInput
                                    label="Correction Reason (Required for audit trail)"
                                    value={reason}
                                    onChangeText={setReason}
                                    placeholder="e.g. Verified morning check-in at site gate"
                                    {...(reasonError ? { error: reasonError } : {})}
                                />
                            ) : null}

                            <PrimaryButton
                                label={
                                    isCorrection ? "Save Correction" : "Update Attendance Status"
                                }
                                loading={isUpdating}
                                onPress={handleSaveStatus}
                                size="md"
                            />
                        </View>

                        {/* Attendance Correction History */}
                        <View>
                            <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                Correction History ({employee.correctionHistory.length})
                            </Text>
                            {employee.correctionHistory.length === 0 ? (
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginTop: 6 },
                                    ]}
                                >
                                    No corrections recorded for this attendance date.
                                </Text>
                            ) : (
                                <View className="mt-2.5 gap-2">
                                    {employee.correctionHistory.map((item) => (
                                        <View
                                            key={item.id}
                                            className="p-3"
                                            style={{
                                                backgroundColor: colors.surfaceMuted,
                                                borderRadius: borderRadius.md,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color: colors.primaryDark,
                                                        fontWeight: "700",
                                                    },
                                                ]}
                                            >
                                                {item.previousStatus} → {item.newStatus}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain, marginTop: 2 },
                                                ]}
                                            >
                                                {item.reason}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary, marginTop: 4 },
                                                ]}
                                            >
                                                {item.changedBy} · {item.changedAt}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}
