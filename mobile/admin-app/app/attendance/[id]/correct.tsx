import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, ErrorState, FormInput, LoadingState, PrimaryButton } from "@/components";
import { attendanceApi } from "@/features/attendance/attendanceApi";
import { ATTENDANCE_STATUS_META, type AttendanceStatus } from "@/features/attendance/types";
import { companyApi } from "@/features/company/companyApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

const ALL_STATUSES: AttendanceStatus[] = [
    "PRESENT",
    "HALF_DAY",
    "ABSENT",
    "LEAVE",
    "HOLIDAY",
    "WEEKLY_OFF",
    "NOT_MARKED",
];

function extractHhMm(isoLocal: string | null): string {
    if (!isoLocal) return "";
    const match = isoLocal.match(/T(\d{2}:\d{2})/);
    return match?.[1] ?? "";
}

export default function AttendanceCorrectionScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const attendanceId = typeof params.id === "string" ? params.id : "";
    const queryClient = useQueryClient();

    const detailQuery = useQuery({
        queryKey: ["attendance", "detail", attendanceId],
        queryFn: () => attendanceApi.getAttendanceDetail(attendanceId),
        enabled: Boolean(attendanceId),
    });

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const companyQuery = useQuery({
        queryKey: ["company", "current"],
        queryFn: () => companyApi.getCurrentCompany(),
    });

    const [status, setStatus] = useState<AttendanceStatus>("PRESENT");
    const [branchId, setBranchId] = useState("");
    const [checkInTime, setCheckInTime] = useState("");
    const [checkOutTime, setCheckOutTime] = useState("");
    const [breakMinutes, setBreakMinutes] = useState("0");
    const [isOvernight, setIsOvernight] = useState(false);
    const [notes, setNotes] = useState("");
    const [reason, setReason] = useState("");
    const [addExtraSession, setAddExtraSession] = useState(false);
    const [extraIn, setExtraIn] = useState("14:00");
    const [extraOut, setExtraOut] = useState("18:00");
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        const rec = detailQuery.data;
        if (!rec) return;
        setStatus(rec.status);
        setBranchId(rec.branch_id);
        setCheckInTime(extractHhMm(rec.check_in_local));
        setCheckOutTime(extractHhMm(rec.check_out_local));
        setBreakMinutes(String(rec.break_minutes));
        setIsOvernight(rec.is_overnight);
        setNotes(rec.notes);
    }, [detailQuery.data]);

    const correctMutation = useMutation({
        mutationFn: async () => {
            if (!reason.trim()) {
                throw new Error("A correction reason is required.");
            }
            const includeTimes = status === "PRESENT" || status === "HALF_DAY";
            return attendanceApi.correctAttendance(attendanceId, {
                status,
                ...(branchId ? { branch_id: branchId } : {}),
                break_minutes: Math.max(0, Number(breakMinutes) || 0),
                is_overnight: isOvernight,
                notes: notes.trim(),
                reason: reason.trim(),
                ...(addExtraSession && includeTimes
                    ? {
                          add_session: {
                              check_in_time: extraIn.trim() || null,
                              check_out_time: extraOut.trim() || null,
                              is_overnight: isOvernight,
                          },
                      }
                    : includeTimes && (checkInTime.trim() || checkOutTime.trim())
                      ? {
                            check_in_time: checkInTime.trim() || null,
                            check_out_time: checkOutTime.trim() || null,
                        }
                      : !includeTimes
                        ? { check_in_at: null, check_out_at: null }
                        : {}),
            });
        },
        onSuccess: async (updated) => {
            queryClient.setQueryData(["attendance", "detail", attendanceId], updated);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-attendance"] }),
            ]);
            router.back();
        },
        onError: (err) => {
            setErrorMsg(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not apply correction.",
            );
        },
    });

    const record = detailQuery.data;
    const branches = branchesQuery.data?.results ?? [];
    const allowMultipleCheckins =
        companyQuery.data?.attendance_policy?.allow_multiple_checkins ?? true;
    const showTimeInputs = status === "PRESENT" || status === "HALF_DAY";

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <KeyboardAvoidingView
                className="flex-1"
                behavior={
                    Platform.OS === "ios"
                        ? "padding"
                        : Platform.OS === "android"
                          ? "height"
                          : undefined
                }
            >
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{
                        paddingHorizontal: spacing.screenHorizontal,
                        paddingBottom: 40,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <AppHeader
                        title="Correct Attendance"
                        subtitle={
                            record
                                ? `${record.employee_name} · ${record.attendance_date}`
                                : "Auditable correction"
                        }
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {detailQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : detailQuery.error || !record ? (
                        <ErrorState
                            message="Could not load attendance record."
                            onRetry={() => void detailQuery.refetch()}
                        />
                    ) : (
                        <View className="gap-4">
                            <View
                                className="gap-3 p-4"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.xl,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <Text
                                    style={[typography.sectionTitle, { color: colors.primaryDark }]}
                                >
                                    Updated Status & Branch
                                </Text>
                                <View className="flex-row flex-wrap gap-2">
                                    {ALL_STATUSES.map((st) => {
                                        const meta = ATTENDANCE_STATUS_META[st];
                                        const active = status === st;
                                        return (
                                            <TouchableOpacity
                                                key={st}
                                                onPress={() => setStatus(st)}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: active
                                                        ? meta.bgColor
                                                        : colors.surfaceMuted,
                                                    borderWidth: 1.5,
                                                    borderColor: active
                                                        ? meta.dotColor
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: active
                                                                ? meta.textColor
                                                                : colors.textSecondary,
                                                            fontWeight: active ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {meta.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <View className="flex-row flex-wrap gap-2">
                                    {branches.map((b) => {
                                        const active = b.id === branchId;
                                        return (
                                            <TouchableOpacity
                                                key={b.id}
                                                onPress={() => setBranchId(b.id)}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: active
                                                        ? colors.primarySoft
                                                        : colors.surfaceMuted,
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: active
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                        },
                                                    ]}
                                                >
                                                    {b.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            {showTimeInputs ? (
                                <View
                                    className="gap-3 p-4"
                                    style={[
                                        shadows.card,
                                        {
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.xl,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            typography.sectionTitle,
                                            { color: colors.primaryDark },
                                        ]}
                                    >
                                        Timing & Break ({record.company_timezone})
                                    </Text>

                                    {allowMultipleCheckins ? (
                                        <View className="flex-row items-center justify-between">
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                Append New Check-In/Out Session
                                            </Text>
                                            <Switch
                                                value={addExtraSession}
                                                onValueChange={setAddExtraSession}
                                                trackColor={{
                                                    false: colors.borderDefault,
                                                    true: colors.primaryLight,
                                                }}
                                                thumbColor={
                                                    addExtraSession
                                                        ? colors.primary
                                                        : colors.surface
                                                }
                                            />
                                        </View>
                                    ) : null}

                                    {addExtraSession ? (
                                        <View className="flex-row gap-3">
                                            <View className="min-w-0 flex-1">
                                                <FormInput
                                                    label="Session In (HH:MM)"
                                                    value={extraIn}
                                                    onChangeText={setExtraIn}
                                                    autoCapitalize="none"
                                                />
                                            </View>
                                            <View className="min-w-0 flex-1">
                                                <FormInput
                                                    label="Session Out (HH:MM)"
                                                    value={extraOut}
                                                    onChangeText={setExtraOut}
                                                    autoCapitalize="none"
                                                />
                                            </View>
                                        </View>
                                    ) : (
                                        <View className="flex-row gap-3">
                                            <View className="min-w-0 flex-1">
                                                <FormInput
                                                    label="Check-In (HH:MM)"
                                                    value={checkInTime}
                                                    onChangeText={setCheckInTime}
                                                    autoCapitalize="none"
                                                    placeholder="09:00"
                                                />
                                            </View>
                                            <View className="min-w-0 flex-1">
                                                <FormInput
                                                    label="Check-Out (HH:MM)"
                                                    value={checkOutTime}
                                                    onChangeText={setCheckOutTime}
                                                    autoCapitalize="none"
                                                    placeholder="18:00"
                                                />
                                            </View>
                                        </View>
                                    )}

                                    <View className="flex-row gap-3">
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="Break (Minutes)"
                                                value={breakMinutes}
                                                onChangeText={setBreakMinutes}
                                                keyboardType="number-pad"
                                            />
                                        </View>
                                        <View className="flex-1 flex-row items-center justify-between pt-5">
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                Overnight
                                            </Text>
                                            <Switch
                                                value={isOvernight}
                                                onValueChange={setIsOvernight}
                                                trackColor={{
                                                    false: colors.borderDefault,
                                                    true: colors.primaryLight,
                                                }}
                                                thumbColor={
                                                    isOvernight ? colors.primary : colors.surface
                                                }
                                            />
                                        </View>
                                    </View>
                                </View>
                            ) : null}

                            <View
                                className="gap-3 p-4"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.xl,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <FormInput
                                    label="Correction Reason *"
                                    value={reason}
                                    onChangeText={setReason}
                                    multiline
                                    placeholder="Mandatory audit reason (e.g. Forgot evening punch-out)"
                                />
                                <FormInput
                                    label="Notes (Optional)"
                                    value={notes}
                                    onChangeText={setNotes}
                                />
                            </View>

                            {errorMsg ? (
                                <View
                                    className="p-3"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: colors.dangerSoft,
                                    }}
                                >
                                    <Text style={[typography.caption, { color: colors.danger }]}>
                                        {errorMsg}
                                    </Text>
                                </View>
                            ) : null}

                            <PrimaryButton
                                label="Save Audited Correction"
                                icon="shield-checkmark-outline"
                                loading={correctMutation.isPending}
                                onPress={() => {
                                    setErrorMsg(null);
                                    correctMutation.mutate();
                                }}
                            />
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
