import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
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
import {
    ATTENDANCE_STATUS_META,
    type AttendanceSessionInput,
    type AttendanceStatus,
} from "@/features/attendance/types";
import { companyApi } from "@/features/company/companyApi";
import { employeeApi } from "@/features/employees/employeeApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const ALL_STATUSES: AttendanceStatus[] = [
    "PRESENT",
    "HALF_DAY",
    "ABSENT",
    "LEAVE",
    "HOLIDAY",
    "WEEKLY_OFF",
    "NOT_MARKED",
];

function todayIso(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function ManualAttendanceFormScreen() {
    const params = useLocalSearchParams<{
        employeeId?: string;
        date?: string;
        branchId?: string;
    }>();
    const queryClient = useQueryClient();

    const [employeeId, setEmployeeId] = useState(
        typeof params.employeeId === "string" ? params.employeeId : "",
    );
    const [branchId, setBranchId] = useState(
        typeof params.branchId === "string" ? params.branchId : "",
    );
    const [attendanceDate, setAttendanceDate] = useState(
        typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
            ? params.date
            : todayIso(),
    );
    const [status, setStatus] = useState<AttendanceStatus>("PRESENT");
    const [checkInTime, setCheckInTime] = useState("09:00");
    const [checkOutTime, setCheckOutTime] = useState("18:00");
    const [breakMinutes, setBreakMinutes] = useState("30");
    const [isOvernight, setIsOvernight] = useState(false);
    const [notes, setNotes] = useState("");
    const [extraSessions, setExtraSessions] = useState<AttendanceSessionInput[]>([]);
    const [formError, setFormError] = useState<string | null>(null);

    const employeesQuery = useQuery({
        queryKey: ["employees", "active-for-attendance"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const companyQuery = useQuery({
        queryKey: ["company", "current"],
        queryFn: () => companyApi.getCurrentCompany(),
    });

    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );
    const branches = branchesQuery.data?.results ?? [];
    const allowMultipleCheckins =
        companyQuery.data?.attendance_policy?.allow_multiple_checkins ?? true;

    useEffect(() => {
        if (!employeeId && employees[0]) {
            setEmployeeId(employees[0].id);
            if (!branchId) setBranchId(employees[0].primary_branch.id);
        }
    }, [employees, employeeId, branchId]);

    useEffect(() => {
        const selected = employees.find((e) => e.id === employeeId);
        if (selected && !branchId) {
            setBranchId(selected.primary_branch.id);
        }
    }, [employeeId, employees, branchId]);

    const createMutation = useMutation({
        mutationFn: async () => {
            if (!employeeId) {
                throw new Error("Select an employee.");
            }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate.trim())) {
                throw new Error("Use YYYY-MM-DD date format.");
            }
            const showTimes = status === "PRESENT" || status === "HALF_DAY";
            const sessions: AttendanceSessionInput[] =
                showTimes && extraSessions.length > 0
                    ? [
                          {
                              ...(checkInTime.trim() ? { check_in_time: checkInTime.trim() } : {}),
                              ...(checkOutTime.trim()
                                  ? { check_out_time: checkOutTime.trim() }
                                  : {}),
                              is_overnight: isOvernight,
                          },
                          ...extraSessions,
                      ]
                    : [];

            return attendanceApi.markManualAttendance({
                employee_id: employeeId,
                attendance_date: attendanceDate.trim(),
                ...(branchId ? { branch_id: branchId } : {}),
                status,
                ...(showTimes && sessions.length === 0
                    ? {
                          ...(checkInTime.trim() ? { check_in_time: checkInTime.trim() } : {}),
                          ...(checkOutTime.trim() ? { check_out_time: checkOutTime.trim() } : {}),
                          is_overnight: isOvernight,
                          break_minutes: Math.max(0, Number(breakMinutes) || 0),
                      }
                    : {
                          break_minutes: showTimes ? Math.max(0, Number(breakMinutes) || 0) : 0,
                          ...(sessions.length > 0 ? { sessions } : {}),
                      }),
                notes: notes.trim(),
            });
        },
        onSuccess: async (created) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-attendance"] }),
            ]);
            router.replace({ pathname: "/attendance/[id]", params: { id: created.id } });
        },
        onError: (err) => {
            setFormError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not save manual attendance.",
            );
        },
    });

    const isLoading = employeesQuery.isLoading || branchesQuery.isLoading;
    const loadError = employeesQuery.error || branchesQuery.error;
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
                        title="Manual Attendance"
                        subtitle={`Company TZ: ${companyQuery.data?.timezone ?? "Asia/Kolkata"}`}
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {isLoading ? (
                        <LoadingState count={4} />
                    ) : loadError ? (
                        <ErrorState
                            title="Could not load employees"
                            message={
                                loadError instanceof ApiClientError
                                    ? loadError.message
                                    : "Check your connection and retry."
                            }
                            onRetry={() => {
                                void employeesQuery.refetch();
                                void branchesQuery.refetch();
                            }}
                        />
                    ) : (
                        <View className="gap-4">
                            {/* Employee Selection */}
                            <View
                                className="gap-2.5 p-4"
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
                                    Employee & Date
                                </Text>

                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={{ gap: 8 }}
                                >
                                    {employees.map((emp) => {
                                        const selected = emp.id === employeeId;
                                        return (
                                            <TouchableOpacity
                                                key={emp.id}
                                                onPress={() => {
                                                    setEmployeeId(emp.id);
                                                    setBranchId(emp.primary_branch.id);
                                                }}
                                                activeOpacity={0.8}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 8,
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: selected
                                                        ? colors.primary
                                                        : colors.surfaceMuted,
                                                    borderWidth: 1,
                                                    borderColor: selected
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: selected
                                                                ? colors.textOnPrimary
                                                                : colors.textMain,
                                                            fontWeight: selected ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {emp.full_name} ({emp.employee_code})
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>

                                <FormInput
                                    label="Attendance Date *"
                                    value={attendanceDate}
                                    onChangeText={setAttendanceDate}
                                    autoCapitalize="none"
                                    placeholder="YYYY-MM-DD"
                                />

                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Branch
                                </Text>
                                <View className="flex-row flex-wrap gap-2">
                                    {branches.map((branch) => {
                                        const active = branch.id === branchId;
                                        return (
                                            <TouchableOpacity
                                                key={branch.id}
                                                onPress={() => setBranchId(branch.id)}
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
                                                            fontWeight: active ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {branch.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            {/* Status & Shift Times */}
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
                                    Status & Shift Timing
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
                                                    paddingVertical: 8,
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

                                {showTimeInputs ? (
                                    <>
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

                                        <View className="flex-row gap-3">
                                            <View className="min-w-0 flex-1">
                                                <FormInput
                                                    label="Break (Minutes)"
                                                    value={breakMinutes}
                                                    onChangeText={setBreakMinutes}
                                                    keyboardType="number-pad"
                                                    placeholder="30"
                                                />
                                            </View>
                                            <View className="flex-1 justify-center pt-4">
                                                <View className="flex-row items-center justify-between">
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textMain },
                                                        ]}
                                                    >
                                                        Overnight Shift
                                                    </Text>
                                                    <Switch
                                                        value={isOvernight}
                                                        onValueChange={setIsOvernight}
                                                        trackColor={{
                                                            false: colors.borderDefault,
                                                            true: colors.primaryLight,
                                                        }}
                                                        thumbColor={
                                                            isOvernight
                                                                ? colors.primary
                                                                : colors.surface
                                                        }
                                                    />
                                                </View>
                                            </View>
                                        </View>

                                        {allowMultipleCheckins ? (
                                            <View className="gap-2 pt-1">
                                                <View className="flex-row items-center justify-between">
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textSecondary },
                                                        ]}
                                                    >
                                                        Additional Check-In/Out Sessions
                                                    </Text>
                                                    <TouchableOpacity
                                                        onPress={() =>
                                                            setExtraSessions((prev) => [
                                                                ...prev,
                                                                {
                                                                    check_in_time: "14:00",
                                                                    check_out_time: "18:00",
                                                                    is_overnight: false,
                                                                },
                                                            ])
                                                        }
                                                        className="flex-row items-center gap-1"
                                                    >
                                                        <Ionicons
                                                            name="add-circle-outline"
                                                            size={iconSizes.sm}
                                                            color={colors.primary}
                                                        />
                                                        <Text
                                                            style={[
                                                                typography.caption,
                                                                {
                                                                    color: colors.primary,
                                                                    fontWeight: "700",
                                                                },
                                                            ]}
                                                        >
                                                            Add Session
                                                        </Text>
                                                    </TouchableOpacity>
                                                </View>

                                                {extraSessions.map((sess, idx) => (
                                                    <View
                                                        key={idx}
                                                        className="flex-row items-end gap-2"
                                                    >
                                                        <View className="min-w-0 flex-1">
                                                            <FormInput
                                                                label={`S${idx + 2} In`}
                                                                value={sess.check_in_time ?? ""}
                                                                onChangeText={(t) =>
                                                                    setExtraSessions((prev) =>
                                                                        prev.map((s, i) =>
                                                                            i === idx
                                                                                ? {
                                                                                      ...s,
                                                                                      check_in_time:
                                                                                          t,
                                                                                  }
                                                                                : s,
                                                                        ),
                                                                    )
                                                                }
                                                            />
                                                        </View>
                                                        <View className="min-w-0 flex-1">
                                                            <FormInput
                                                                label={`S${idx + 2} Out`}
                                                                value={sess.check_out_time ?? ""}
                                                                onChangeText={(t) =>
                                                                    setExtraSessions((prev) =>
                                                                        prev.map((s, i) =>
                                                                            i === idx
                                                                                ? {
                                                                                      ...s,
                                                                                      check_out_time:
                                                                                          t,
                                                                                  }
                                                                                : s,
                                                                        ),
                                                                    )
                                                                }
                                                            />
                                                        </View>
                                                        <TouchableOpacity
                                                            onPress={() =>
                                                                setExtraSessions((prev) =>
                                                                    prev.filter(
                                                                        (_, i) => i !== idx,
                                                                    ),
                                                                )
                                                            }
                                                            style={{ paddingBottom: 12 }}
                                                        >
                                                            <Ionicons
                                                                name="trash-outline"
                                                                size={iconSizes.md}
                                                                color={colors.danger}
                                                            />
                                                        </TouchableOpacity>
                                                    </View>
                                                ))}
                                            </View>
                                        ) : null}
                                    </>
                                ) : null}

                                <FormInput
                                    label="Notes (Optional)"
                                    value={notes}
                                    onChangeText={setNotes}
                                    multiline
                                    placeholder="Shift notes, leave reason, or remarks"
                                />
                            </View>

                            {formError ? (
                                <View
                                    className="p-3"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: colors.dangerSoft,
                                    }}
                                >
                                    <Text style={[typography.caption, { color: colors.danger }]}>
                                        {formError}
                                    </Text>
                                </View>
                            ) : null}

                            <PrimaryButton
                                label="Save Manual Attendance"
                                icon="checkmark-circle-outline"
                                loading={createMutation.isPending}
                                onPress={() => {
                                    setFormError(null);
                                    createMutation.mutate();
                                }}
                            />
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
