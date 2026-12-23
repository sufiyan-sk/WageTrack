import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    Switch,
    Text,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    DatePickerField,
    DropdownSelector,
    EmployeeSelector,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    usePortal,
    type DropdownOption,
} from "@/components";
import { getTodayIsoDate } from "@/components/DatePickerModal";
import type { PaymentSchedule } from "@/features/company/types";
import { employeeApi } from "@/features/employees/employeeApi";
import type {
    CompensationProfileItem,
    CompensationType,
    HalfDayPolicy,
    OvertimePolicy,
    WorkingDayPolicy,
} from "@/features/wages/types";
import { formatCurrency, wagesApi } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const COMP_TYPE_OPTIONS: DropdownOption<CompensationType>[] = [
    {
        value: "DAILY",
        label: "Daily Wage",
        subtitle: "Fixed per-day pay, payable day rules & half-day ratio",
        icon: "sunny-outline",
    },
    {
        value: "WEEKLY",
        label: "Weekly Salary",
        subtitle: "Fixed weekly salary with absence & overtime rules",
        icon: "today-outline",
    },
    {
        value: "HOURLY",
        label: "Hourly Rate",
        subtitle: "Calculated from approved hours minus break rules + OT",
        icon: "time-outline",
    },
    {
        value: "MONTHLY",
        label: "Monthly Salary",
        subtitle: "Period salary with working-day & unpaid absence rules",
        icon: "calendar-outline",
    },
];

const FREQUENCY_OPTIONS: DropdownOption<PaymentSchedule>[] = [
    { value: "DAILY", label: "Daily Payout" },
    { value: "WEEKLY", label: "Weekly Payout" },
    { value: "BIWEEKLY", label: "Bi-Weekly Payout" },
    { value: "MONTHLY", label: "Monthly Payout" },
    { value: "FLEXIBLE", label: "Flexible Schedule" },
];

const OVERTIME_OPTIONS: DropdownOption<OvertimePolicy>[] = [
    { value: "MULTIPLIER", label: "Rate Multiplier (e.g. 1.5x)", icon: "flash-outline" },
    { value: "FIXED_HOURLY", label: "Fixed Hourly OT Rate", icon: "cash-outline" },
    { value: "DISABLED", label: "No Overtime", icon: "close-circle-outline" },
];

const HALF_DAY_OPTIONS: DropdownOption<HalfDayPolicy>[] = [
    { value: "RATIO", label: "Percentage / Ratio (e.g. 0.50)" },
    { value: "FIXED_AMOUNT", label: "Fixed Half-Day Amount" },
];

const WORKING_DAY_OPTIONS: DropdownOption<WorkingDayPolicy>[] = [
    { value: "FIXED_30_DAYS", label: "Fixed 30 Days / Month" },
    { value: "CALENDAR_DAYS", label: "Actual Calendar Days (28–31)" },
    { value: "FIXED_WORKING_DAYS", label: "Custom Working Days (e.g. 26)" },
];

function addDaysIso(isoDate: string, days: number): string {
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return getTodayIsoDate();
    const dt = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]! + days));
    return dt.toISOString().slice(0, 10);
}

function getNextValidStartDate(existingStartDate: string): string {
    const today = getTodayIsoDate();
    const minNext = addDaysIso(existingStartDate, 1);
    return minNext > today ? minNext : today;
}

export default function ConfigureCompensationScreen() {
    const portal = usePortal();
    const params = useLocalSearchParams<{
        employeeId?: string;
        profileId?: string;
        mode?: string;
    }>();
    const queryClient = useQueryClient();

    const initialEmployeeId = typeof params.employeeId === "string" ? params.employeeId : "";
    const initialMode: "edit" | "new_version" = params.mode === "edit" ? "edit" : "new_version";

    const [employeeId, setEmployeeId] = useState(initialEmployeeId);
    const [actionMode, setActionMode] = useState<"edit" | "new_version">(initialMode);
    const [hydratedProfileKey, setHydratedProfileKey] = useState("");

    const [compensationType, setCompensationType] = useState<CompensationType>("DAILY");
    const [rate, setRate] = useState("700");
    const [effectiveStartDate, setEffectiveStartDate] = useState(getTodayIsoDate());
    const [paymentFrequency, setPaymentFrequency] = useState<PaymentSchedule>("MONTHLY");
    const [standardWorkHours, setStandardWorkHours] = useState("8.00");

    const [overtimePolicy, setOvertimePolicy] = useState<OvertimePolicy>("MULTIPLIER");
    const [overtimeMultiplier, setOvertimeMultiplier] = useState("1.50");
    const [overtimeHourlyRate, setOvertimeHourlyRate] = useState("");

    const [halfDayPolicy, setHalfDayPolicy] = useState<HalfDayPolicy>("RATIO");
    const [halfDayRatio, setHalfDayRatio] = useState("0.500");
    const [halfDayFixedAmount, setHalfDayFixedAmount] = useState("");

    const [payOnHoliday, setPayOnHoliday] = useState(true);
    const [payOnWeeklyOff, setPayOnWeeklyOff] = useState(true);
    const [payOnLeave, setPayOnLeave] = useState(false);
    const [deductBreaks, setDeductBreaks] = useState(true);

    const [workingDayPolicy, setWorkingDayPolicy] = useState<WorkingDayPolicy>("FIXED_30_DAYS");
    const [monthlyWorkingDays, setMonthlyWorkingDays] = useState("26");
    const [deductUnpaidAbsence, setDeductUnpaidAbsence] = useState(true);
    const [notes, setNotes] = useState("");
    const [formError, setFormError] = useState<string | null>(null);

    const employeesQuery = useQuery({
        queryKey: ["employees", "active-for-compensation"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });

    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );

    useEffect(() => {
        if (!employeeId && employees[0]) {
            setEmployeeId(employees[0].id);
            setPaymentFrequency(employees[0].payment_schedule);
        }
    }, [employees, employeeId]);

    const employeeCompQuery = useQuery({
        queryKey: ["employee-compensation", employeeId],
        queryFn: () => wagesApi.getEmployeeCompensation(employeeId),
        enabled: Boolean(employeeId),
    });

    const currentProfile: CompensationProfileItem | null =
        employeeCompQuery.data?.current_profile ?? null;
    const canEditInPlace = Boolean(currentProfile?.can_edit_in_place);
    const isEditingInPlace = actionMode === "edit" && canEditInPlace && currentProfile !== null;

    // Pre-fill active profile values and compute smart non-overlapping start date
    useEffect(() => {
        if (!employeeId || employeeCompQuery.isLoading) return;
        const targetKey = `${employeeId}:${currentProfile?.id ?? "none"}`;
        if (hydratedProfileKey === targetKey) return;

        setHydratedProfileKey(targetKey);
        if (currentProfile) {
            setCompensationType(currentProfile.compensation_type);
            setRate(currentProfile.rate);
            setPaymentFrequency(currentProfile.payment_frequency);
            setStandardWorkHours(currentProfile.standard_work_hours);
            setOvertimePolicy(currentProfile.overtime_policy);
            setOvertimeMultiplier(currentProfile.overtime_multiplier);
            setOvertimeHourlyRate(currentProfile.overtime_hourly_rate ?? "");
            setHalfDayPolicy(currentProfile.half_day_policy);
            setHalfDayRatio(currentProfile.half_day_ratio);
            setHalfDayFixedAmount(currentProfile.half_day_fixed_amount ?? "");
            setPayOnHoliday(currentProfile.pay_on_holiday);
            setPayOnWeeklyOff(currentProfile.pay_on_weekly_off);
            setPayOnLeave(currentProfile.pay_on_leave);
            setDeductBreaks(currentProfile.deduct_breaks);
            setWorkingDayPolicy(currentProfile.working_day_policy);
            setMonthlyWorkingDays(String(currentProfile.monthly_working_days || 26));
            setDeductUnpaidAbsence(currentProfile.deduct_unpaid_absence);
            setNotes(currentProfile.notes ?? "");

            if (initialMode === "edit" && currentProfile.can_edit_in_place) {
                setActionMode("edit");
                setEffectiveStartDate(currentProfile.effective_start_date);
            } else {
                setActionMode("new_version");
                setEffectiveStartDate(getNextValidStartDate(currentProfile.effective_start_date));
            }
        } else {
            const matchedEmp = employees.find((e) => e.id === employeeId);
            setActionMode("new_version");
            setEffectiveStartDate(getTodayIsoDate());
            if (matchedEmp) {
                setPaymentFrequency(matchedEmp.payment_schedule);
            }
        }
    }, [
        employeeId,
        employeeCompQuery.isLoading,
        currentProfile,
        hydratedProfileKey,
        initialMode,
        employees,
    ]);

    function handleSwitchMode(nextMode: "edit" | "new_version") {
        setFormError(null);
        setActionMode(nextMode);
        if (!currentProfile) return;
        if (nextMode === "edit" && currentProfile.can_edit_in_place) {
            setEffectiveStartDate(currentProfile.effective_start_date);
        } else {
            setEffectiveStartDate(getNextValidStartDate(currentProfile.effective_start_date));
        }
    }

    const saveMutation = useMutation({
        mutationFn: async () => {
            if (!employeeId) {
                throw new Error("Select an employee.");
            }
            const parsedRate = Number(rate);
            if (!rate.trim() || Number.isNaN(parsedRate) || parsedRate <= 0) {
                throw new Error("Enter a valid positive rate amount.");
            }
            const sharedFields = {
                compensation_type: compensationType,
                rate: parsedRate.toFixed(2),
                effective_start_date: effectiveStartDate,
                payment_frequency: paymentFrequency,
                standard_work_hours: standardWorkHours.trim() || "8.00",
                overtime_policy: overtimePolicy,
                overtime_multiplier: overtimeMultiplier.trim() || "1.50",
                overtime_hourly_rate:
                    overtimePolicy === "FIXED_HOURLY" && overtimeHourlyRate.trim()
                        ? Number(overtimeHourlyRate).toFixed(2)
                        : null,
                half_day_policy: halfDayPolicy,
                half_day_ratio: halfDayRatio.trim() || "0.500",
                half_day_fixed_amount:
                    halfDayPolicy === "FIXED_AMOUNT" && halfDayFixedAmount.trim()
                        ? Number(halfDayFixedAmount).toFixed(2)
                        : null,
                pay_on_holiday: payOnHoliday,
                pay_on_weekly_off: payOnWeeklyOff,
                pay_on_leave: payOnLeave,
                deduct_breaks: deductBreaks,
                working_day_policy: workingDayPolicy,
                monthly_working_days:
                    workingDayPolicy === "FIXED_WORKING_DAYS"
                        ? Math.max(1, Number(monthlyWorkingDays) || 26)
                        : 30,
                deduct_unpaid_absence: deductUnpaidAbsence,
                notes: notes.trim(),
            };

            if (isEditingInPlace && currentProfile) {
                return wagesApi.updateCompensation(currentProfile.id, sharedFields);
            }
            return wagesApi.createCompensation({
                employee_id: employeeId,
                ...sharedFields,
            });
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["compensation"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-compensation"] }),
                queryClient.invalidateQueries({ queryKey: ["financial"] }),
            ]);
            router.replace({
                pathname: "/employees/[id]",
                params: { id: employeeId },
            });
        },
        onError: (err) => {
            setFormError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not save compensation profile.",
            );
        },
    });

    const rateLabel =
        compensationType === "DAILY"
            ? "Daily Wage Amount *"
            : compensationType === "WEEKLY"
              ? "Weekly Salary Amount *"
              : compensationType === "HOURLY"
                ? "Hourly Rate *"
                : "Monthly Salary Amount *";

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
                    onScrollBeginDrag={() => portal?.dismissAll()}
                    showsVerticalScrollIndicator={false}
                >
                    <AppHeader
                        title={
                            isEditingInPlace
                                ? "Edit Compensation Profile"
                                : "Configure Compensation"
                        }
                        subtitle={
                            isEditingInPlace
                                ? "Update active profile details before wages are generated"
                                : "Historical rates are closed automatically, never overwritten"
                        }
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {employeesQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : employeesQuery.error ? (
                        <ErrorState
                            message="Could not load employees."
                            onRetry={() => void employeesQuery.refetch()}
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
                                    Employee & Effective Rate
                                </Text>

                                <EmployeeSelector
                                    label="Employee *"
                                    employees={employees}
                                    selectedEmployeeId={employeeId}
                                    onSelect={(emp) => {
                                        setEmployeeId(emp.id);
                                        setHydratedProfileKey("");
                                        setFormError(null);
                                        setPaymentFrequency(emp.payment_schedule);
                                    }}
                                />

                                {currentProfile ? (
                                    <View
                                        className="gap-2.5 p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: colors.primarySoft,
                                            borderWidth: 1,
                                            borderColor: colors.primaryBorderSoft,
                                        }}
                                    >
                                        <View className="flex-row items-center gap-2">
                                            <Ionicons
                                                name="information-circle-outline"
                                                size={iconSizes.sm}
                                                color={colors.primaryDark}
                                            />
                                            <Text
                                                className="flex-1"
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color: colors.primaryDark,
                                                        fontWeight: "700",
                                                    },
                                                ]}
                                            >
                                                Active: {currentProfile.compensation_type} ·{" "}
                                                {formatCurrency(currentProfile.rate)} (from{" "}
                                                {currentProfile.effective_start_date})
                                            </Text>
                                        </View>

                                        {canEditInPlace ? (
                                            <>
                                                <View className="flex-row gap-2">
                                                    <Pressable
                                                        onPress={() => handleSwitchMode("edit")}
                                                        className="flex-1 items-center py-2"
                                                        style={{
                                                            borderRadius: borderRadius.md,
                                                            backgroundColor:
                                                                actionMode === "edit"
                                                                    ? colors.primary
                                                                    : colors.surface,
                                                        }}
                                                    >
                                                        <Text
                                                            style={[
                                                                typography.micro,
                                                                {
                                                                    color:
                                                                        actionMode === "edit"
                                                                            ? "#FFFFFF"
                                                                            : colors.primaryDark,
                                                                },
                                                            ]}
                                                        >
                                                            Edit Active Profile
                                                        </Text>
                                                    </Pressable>
                                                    <Pressable
                                                        onPress={() =>
                                                            handleSwitchMode("new_version")
                                                        }
                                                        className="flex-1 items-center py-2"
                                                        style={{
                                                            borderRadius: borderRadius.md,
                                                            backgroundColor:
                                                                actionMode === "new_version"
                                                                    ? colors.primary
                                                                    : colors.surface,
                                                        }}
                                                    >
                                                        <Text
                                                            style={[
                                                                typography.micro,
                                                                {
                                                                    color:
                                                                        actionMode === "new_version"
                                                                            ? "#FFFFFF"
                                                                            : colors.primaryDark,
                                                                },
                                                            ]}
                                                        >
                                                            New Effective Rate
                                                        </Text>
                                                    </Pressable>
                                                </View>
                                                <Text
                                                    style={[
                                                        typography.micro,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {actionMode === "edit"
                                                        ? "No wages have been generated from this profile yet—edits update it directly."
                                                        : "Creates a new effective-dated profile and closes the current one on the day before."}
                                                </Text>
                                            </>
                                        ) : (
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                Wage entries already exist for this profile, so past
                                                rates stay locked. Saving creates a new version from
                                                the selected Effective Start Date.
                                            </Text>
                                        )}
                                    </View>
                                ) : null}

                                <DropdownSelector
                                    label="Compensation Structure *"
                                    options={COMP_TYPE_OPTIONS}
                                    value={compensationType}
                                    onSelect={(opt) => setCompensationType(opt.value)}
                                />

                                <View className="flex-row gap-3">
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label={rateLabel}
                                            value={rate}
                                            onChangeText={setRate}
                                            keyboardType="decimal-pad"
                                            placeholder="700.00"
                                        />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Std Hours / Day"
                                            value={standardWorkHours}
                                            onChangeText={setStandardWorkHours}
                                            keyboardType="decimal-pad"
                                            placeholder="8.00"
                                        />
                                    </View>
                                </View>

                                <DatePickerField
                                    label="Effective Start Date *"
                                    value={effectiveStartDate}
                                    onChange={setEffectiveStartDate}
                                    modalTitle="Select Effective Start Date"
                                />

                                <DropdownSelector
                                    label="Payment Frequency"
                                    options={FREQUENCY_OPTIONS}
                                    value={paymentFrequency}
                                    onSelect={(opt) => setPaymentFrequency(opt.value)}
                                    icon="calendar-number-outline"
                                />
                            </View>

                            {/* Structure Rules */}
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
                                    Overtime & Payable Rules
                                </Text>

                                <DropdownSelector
                                    label="Overtime Policy"
                                    options={OVERTIME_OPTIONS}
                                    value={overtimePolicy}
                                    onSelect={(opt) => setOvertimePolicy(opt.value)}
                                    icon="flash-outline"
                                />

                                {overtimePolicy === "MULTIPLIER" ? (
                                    <FormInput
                                        label="Overtime Multiplier (x)"
                                        value={overtimeMultiplier}
                                        onChangeText={setOvertimeMultiplier}
                                        keyboardType="decimal-pad"
                                        placeholder="1.50"
                                    />
                                ) : overtimePolicy === "FIXED_HOURLY" ? (
                                    <FormInput
                                        label="Fixed Overtime Hourly Rate *"
                                        value={overtimeHourlyRate}
                                        onChangeText={setOvertimeHourlyRate}
                                        keyboardType="decimal-pad"
                                        placeholder="150.00"
                                    />
                                ) : null}

                                <DropdownSelector
                                    label="Half-Day Policy"
                                    options={HALF_DAY_OPTIONS}
                                    value={halfDayPolicy}
                                    onSelect={(opt) => setHalfDayPolicy(opt.value)}
                                    icon="contrast-outline"
                                />

                                {halfDayPolicy === "RATIO" ? (
                                    <FormInput
                                        label="Half-Day Ratio"
                                        value={halfDayRatio}
                                        onChangeText={setHalfDayRatio}
                                        keyboardType="decimal-pad"
                                        placeholder="0.500"
                                    />
                                ) : (
                                    <FormInput
                                        label="Fixed Half-Day Amount *"
                                        value={halfDayFixedAmount}
                                        onChangeText={setHalfDayFixedAmount}
                                        keyboardType="decimal-pad"
                                        placeholder="350.00"
                                    />
                                )}

                                {compensationType === "MONTHLY" ? (
                                    <>
                                        <DropdownSelector
                                            label="Working-Day Policy"
                                            options={WORKING_DAY_OPTIONS}
                                            value={workingDayPolicy}
                                            onSelect={(opt) => setWorkingDayPolicy(opt.value)}
                                            icon="calendar-outline"
                                        />
                                        {workingDayPolicy === "FIXED_WORKING_DAYS" ? (
                                            <FormInput
                                                label="Working Days per Month"
                                                value={monthlyWorkingDays}
                                                onChangeText={setMonthlyWorkingDays}
                                                keyboardType="number-pad"
                                                placeholder="26"
                                            />
                                        ) : null}
                                    </>
                                ) : null}

                                <View className="gap-2.5 pt-1">
                                    {compensationType === "HOURLY" ? (
                                        <View className="flex-row items-center justify-between">
                                            <Text
                                                style={[
                                                    typography.body,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                Deduct break duration from hours
                                            </Text>
                                            <Switch
                                                value={deductBreaks}
                                                onValueChange={setDeductBreaks}
                                                trackColor={{
                                                    false: colors.borderDefault,
                                                    true: colors.primaryLight,
                                                }}
                                                thumbColor={
                                                    deductBreaks ? colors.primary : colors.surface
                                                }
                                            />
                                        </View>
                                    ) : null}

                                    {compensationType === "MONTHLY" ? (
                                        <View className="flex-row items-center justify-between">
                                            <Text
                                                style={[
                                                    typography.body,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                Deduct unpaid absences
                                            </Text>
                                            <Switch
                                                value={deductUnpaidAbsence}
                                                onValueChange={setDeductUnpaidAbsence}
                                                trackColor={{
                                                    false: colors.borderDefault,
                                                    true: colors.primaryLight,
                                                }}
                                                thumbColor={
                                                    deductUnpaidAbsence
                                                        ? colors.primary
                                                        : colors.surface
                                                }
                                            />
                                        </View>
                                    ) : null}

                                    <View className="flex-row items-center justify-between">
                                        <Text style={[typography.body, { color: colors.textMain }]}>
                                            Pay on Holidays
                                        </Text>
                                        <Switch
                                            value={payOnHoliday}
                                            onValueChange={setPayOnHoliday}
                                            trackColor={{
                                                false: colors.borderDefault,
                                                true: colors.primaryLight,
                                            }}
                                            thumbColor={
                                                payOnHoliday ? colors.primary : colors.surface
                                            }
                                        />
                                    </View>

                                    <View className="flex-row items-center justify-between">
                                        <Text style={[typography.body, { color: colors.textMain }]}>
                                            Pay on Weekly Offs
                                        </Text>
                                        <Switch
                                            value={payOnWeeklyOff}
                                            onValueChange={setPayOnWeeklyOff}
                                            trackColor={{
                                                false: colors.borderDefault,
                                                true: colors.primaryLight,
                                            }}
                                            thumbColor={
                                                payOnWeeklyOff ? colors.primary : colors.surface
                                            }
                                        />
                                    </View>

                                    <View className="flex-row items-center justify-between">
                                        <Text style={[typography.body, { color: colors.textMain }]}>
                                            Pay on Leave Days (Paid Leave)
                                        </Text>
                                        <Switch
                                            value={payOnLeave}
                                            onValueChange={setPayOnLeave}
                                            trackColor={{
                                                false: colors.borderDefault,
                                                true: colors.primaryLight,
                                            }}
                                            thumbColor={
                                                payOnLeave ? colors.primary : colors.surface
                                            }
                                        />
                                    </View>
                                </View>

                                <FormInput
                                    label="Notes (Optional)"
                                    value={notes}
                                    onChangeText={setNotes}
                                    multiline
                                    placeholder="Revision reason or agreement note"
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
                                label={
                                    isEditingInPlace
                                        ? "Update Active Profile"
                                        : "Save New Compensation Profile"
                                }
                                icon="checkmark-circle-outline"
                                loading={saveMutation.isPending}
                                onPress={() => {
                                    setFormError(null);
                                    saveMutation.mutate();
                                }}
                            />
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
