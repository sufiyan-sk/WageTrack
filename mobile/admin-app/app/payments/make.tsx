import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ConfirmationDialog,
    DatePickerField,
    EmployeeSelector,
    FormInput,
    LoadingState,
    PrimaryButton,
    SummaryCard,
    usePortal,
} from "@/components";
import { formatReadableDate, getTodayIsoDate } from "@/components/DatePickerModal";
import { employeeApi } from "@/features/employees/employeeApi";
import {
    generateIdempotencyKey,
    PAYMENT_METHOD_LABELS,
    PAYMENT_TYPE_LABELS,
    paymentsApi,
} from "@/features/payments/paymentsApi";
import type { CreatablePaymentType, PaymentMethod } from "@/features/payments/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const PAYMENT_TYPES: { label: string; value: CreatablePaymentType }[] = [
    { label: "Wage", value: "WAGE_PAYMENT" },
    { label: "Salary", value: "SALARY_PAYMENT" },
    { label: "Advance", value: "ADVANCE_PAYMENT" },
    { label: "Bonus", value: "BONUS_PAYMENT" },
    { label: "Other", value: "OTHER_PAYMENT" },
];

const PAYMENT_METHODS: {
    label: string;
    value: PaymentMethod;
    icon:
        | "cash-outline"
        | "phone-portrait-outline"
        | "business-outline"
        | "ellipsis-horizontal-circle-outline";
}[] = [
    { label: "Cash", value: "CASH", icon: "cash-outline" },
    { label: "UPI", value: "UPI", icon: "phone-portrait-outline" },
    { label: "Bank", value: "BANK_TRANSFER", icon: "business-outline" },
    { label: "Other", value: "OTHER", icon: "ellipsis-horizontal-circle-outline" },
];

export default function MakePaymentScreen() {
    const params = useLocalSearchParams<{
        employeeId?: string;
        advanceId?: string;
        type?: string;
        amount?: string;
    }>();
    const portal = usePortal();
    const queryClient = useQueryClient();

    const initialType: CreatablePaymentType =
        params.type === "ADVANCE_PAYMENT" ||
        params.type === "SALARY_PAYMENT" ||
        params.type === "BONUS_PAYMENT" ||
        params.type === "OTHER_PAYMENT"
            ? params.type
            : "WAGE_PAYMENT";

    const [employeeId, setEmployeeId] = useState(
        typeof params.employeeId === "string" ? params.employeeId : "",
    );
    const [paymentType, setPaymentType] = useState<CreatablePaymentType>(initialType);
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
    const [amount, setAmount] = useState(typeof params.amount === "string" ? params.amount : "");
    const [paymentDate, setPaymentDate] = useState(getTodayIsoDate());
    const [referenceNumber, setReferenceNumber] = useState("");
    const [notes, setNotes] = useState("");
    const [allocationMode, setAllocationMode] = useState<"FIFO" | "SELECTED">("FIFO");
    const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
    const [selectedAdvanceId, setSelectedAdvanceId] = useState(
        typeof params.advanceId === "string" ? params.advanceId : "",
    );
    const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey("pay"));
    const [showConfirm, setShowConfirm] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const employeesQuery = useQuery({
        queryKey: ["employees", "active-for-payment"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });

    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );

    useEffect(() => {
        const firstEmp = employees[0];
        if (!employeeId && firstEmp) {
            setEmployeeId(firstEmp.id);
        }
    }, [employeeId, employees]);

    const outstandingQuery = useQuery({
        queryKey: ["employee-outstanding", employeeId],
        queryFn: () => paymentsApi.getEmployeeOutstanding(employeeId),
        enabled: Boolean(employeeId),
    });

    const overview = outstandingQuery.data;
    const currency = overview?.currency_code ?? "INR";
    const summary = overview?.summary;
    const unpaidEntries = useMemo(() => overview?.unpaid_entries ?? [], [overview?.unpaid_entries]);
    const approvedAdvances = useMemo(
        () =>
            (overview?.advances ?? []).filter(
                (adv) =>
                    adv.status === "APPROVED" ||
                    adv.status === "DISBURSED" ||
                    adv.status === "PARTIALLY_RECOVERED",
            ),
        [overview?.advances],
    );

    const isAllocatableType = paymentType === "WAGE_PAYMENT" || paymentType === "SALARY_PAYMENT";
    const selectedEmployee = employees.find((e) => e.id === employeeId);

    const selectedEntriesTotal = useMemo(() => {
        if (allocationMode !== "SELECTED" || selectedEntryIds.length === 0) return 0;
        return unpaidEntries
            .filter((entry) => selectedEntryIds.includes(entry.id))
            .reduce(
                (acc, entry) =>
                    acc + Math.max(0, Number(entry.final_amount) - Number(entry.paid_amount)),
                0,
            );
    }, [allocationMode, selectedEntryIds, unpaidEntries]);

    function toggleEntrySelection(entryId: string) {
        setSelectedEntryIds((prev) =>
            prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId],
        );
        setIdempotencyKey(generateIdempotencyKey("pay"));
    }

    function handleReviewBeforeSubmit() {
        setFormError(null);
        if (!employeeId) {
            setFormError("Please select an employee.");
            return;
        }
        const parsed = Number(amount);
        if (!amount.trim() || Number.isNaN(parsed) || parsed <= 0) {
            setFormError("Enter a valid positive payment amount.");
            return;
        }
        if (isAllocatableType && allocationMode === "SELECTED" && selectedEntryIds.length === 0) {
            setFormError("Select at least one unpaid wage entry or switch to FIFO allocation.");
            return;
        }
        if (
            isAllocatableType &&
            allocationMode === "SELECTED" &&
            parsed > selectedEntriesTotal + 0.001
        ) {
            setFormError(
                `Payment (${formatCurrency(parsed, currency)}) exceeds selected entries unpaid balance (${formatCurrency(selectedEntriesTotal, currency)}).`,
            );
            return;
        }
        setShowConfirm(true);
    }

    const createPaymentMutation = useMutation({
        mutationFn: async () => {
            const parsed = Number(amount);
            return paymentsApi.createPayment({
                employee_id: employeeId,
                payment_type: paymentType,
                payment_method: paymentMethod,
                amount: parsed.toFixed(2),
                payment_date: paymentDate,
                ...(referenceNumber.trim() ? { reference_number: referenceNumber.trim() } : {}),
                ...(notes.trim() ? { notes: notes.trim() } : {}),
                idempotency_key: idempotencyKey,
                ...(paymentType === "ADVANCE_PAYMENT" && selectedAdvanceId
                    ? { advance_id: selectedAdvanceId }
                    : {}),
                ...(isAllocatableType &&
                allocationMode === "SELECTED" &&
                selectedEntryIds.length > 0
                    ? { wage_ledger_entry_ids: selectedEntryIds }
                    : {}),
            });
        },
        onSuccess: async (tx) => {
            setShowConfirm(false);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["payments"] }),
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
                queryClient.invalidateQueries({ queryKey: ["advances"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-outstanding", employeeId] }),
                queryClient.invalidateQueries({ queryKey: ["employee-payments", employeeId] }),
                queryClient.invalidateQueries({ queryKey: ["employee-wages", employeeId] }),
            ]);
            router.replace({
                pathname: "/payments/[id]",
                params: { id: tx.id, justCreated: "1" },
            });
        },
        onError: (err) => {
            setShowConfirm(false);
            setFormError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not submit payment.",
            );
        },
    });

    const outstandingNum = Number(summary?.outstanding_balance ?? 0);

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <KeyboardAvoidingView
                behavior={Platform.OS === "ios" ? "padding" : undefined}
                className="flex-1"
            >
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{
                        paddingHorizontal: spacing.screenHorizontal,
                        paddingBottom: 44,
                    }}
                    keyboardShouldPersistTaps="handled"
                    onScrollBeginDrag={() => portal?.dismissAll()}
                    showsVerticalScrollIndicator={false}
                >
                    <AppHeader
                        title="Make Payment"
                        subtitle="Partial or full disbursement with receipt"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {/* Employee Selection */}
                    <EmployeeSelector
                        label="Employee *"
                        employees={employees}
                        selectedEmployeeId={employeeId}
                        loading={employeesQuery.isLoading}
                        onSelect={(emp) => {
                            setEmployeeId(emp.id);
                            setSelectedEntryIds([]);
                            setSelectedAdvanceId("");
                            setIdempotencyKey(generateIdempotencyKey("pay"));
                        }}
                    />

                    {/* Live Employee Financial Summary */}
                    <View className="mt-4">
                        {outstandingQuery.isLoading ? (
                            <LoadingState count={2} />
                        ) : summary ? (
                            <SummaryCard
                                variant="deep"
                                badgeText={overview?.employee.branch_name ?? "BALANCE"}
                                title="Outstanding Wage Balance"
                                heroValue={formatCurrency(summary.outstanding_balance, currency)}
                                subtitle={`Outstanding Advance: ${formatCurrency(summary.outstanding_advance, currency)}`}
                                metrics={[
                                    {
                                        label: "Total Earned",
                                        value: formatCurrency(summary.earned_total, currency),
                                    },
                                    {
                                        label: "Total Paid",
                                        value: formatCurrency(summary.paid_total, currency),
                                    },
                                    {
                                        label: "Unpaid Entries",
                                        value: `${unpaidEntries.length}`,
                                    },
                                ]}
                            />
                        ) : null}
                    </View>

                    {/* Payment Type */}
                    <View
                        className="mt-4 gap-3 p-4"
                        style={[
                            shadows.card,
                            {
                                borderRadius: borderRadius.xl,
                                backgroundColor: colors.surface,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Payment Details
                        </Text>

                        <View>
                            <Text
                                style={[
                                    typography.micro,
                                    { color: colors.textSecondary, marginBottom: 6 },
                                ]}
                            >
                                PAYMENT TYPE
                            </Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                <View className="flex-row gap-2">
                                    {PAYMENT_TYPES.map((opt) => {
                                        const active = paymentType === opt.value;
                                        return (
                                            <Pressable
                                                key={opt.value}
                                                onPress={() => {
                                                    setPaymentType(opt.value);
                                                    setIdempotencyKey(
                                                        generateIdempotencyKey("pay"),
                                                    );
                                                }}
                                                className="px-3.5 py-2"
                                                style={{
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: active
                                                        ? colors.primary
                                                        : colors.surfaceMuted,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: active
                                                                ? "#FFFFFF"
                                                                : colors.textMain,
                                                            fontWeight: active ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {opt.label}
                                                </Text>
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            </ScrollView>
                        </View>

                        {/* Amount + Quick Fill Chips */}
                        <View>
                            <FormInput
                                label={`Amount (${currency}) *`}
                                value={amount}
                                onChangeText={(val) => {
                                    setAmount(val);
                                    setIdempotencyKey(generateIdempotencyKey("pay"));
                                }}
                                placeholder="e.g. 400.00"
                                keyboardType="decimal-pad"
                            />
                            {isAllocatableType && outstandingNum > 0 ? (
                                <View className="mt-2 flex-row flex-wrap gap-2">
                                    <Pressable
                                        onPress={() => {
                                            setAmount(outstandingNum.toFixed(2));
                                            setIdempotencyKey(generateIdempotencyKey("pay"));
                                        }}
                                        className="px-3 py-1"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Text style={[typography.micro, { color: colors.primary }]}>
                                            Full Outstanding (
                                            {formatCurrency(outstandingNum, currency)})
                                        </Text>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => {
                                            setAmount((outstandingNum / 2).toFixed(2));
                                            setIdempotencyKey(generateIdempotencyKey("pay"));
                                        }}
                                        className="px-3 py-1"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.surfaceMuted,
                                        }}
                                    >
                                        <Text
                                            style={[typography.micro, { color: colors.textMain }]}
                                        >
                                            Half ({formatCurrency(outstandingNum / 2, currency)})
                                        </Text>
                                    </Pressable>
                                </View>
                            ) : null}
                        </View>

                        {/* Payment Method */}
                        <View>
                            <Text
                                style={[
                                    typography.micro,
                                    { color: colors.textSecondary, marginBottom: 6 },
                                ]}
                            >
                                PAYMENT METHOD
                            </Text>
                            <View className="flex-row flex-wrap gap-2">
                                {PAYMENT_METHODS.map((opt) => {
                                    const active = paymentMethod === opt.value;
                                    return (
                                        <Pressable
                                            key={opt.value}
                                            onPress={() => setPaymentMethod(opt.value)}
                                            className="flex-row items-center gap-1.5 px-3 py-2"
                                            style={{
                                                borderRadius: borderRadius.md,
                                                backgroundColor: active
                                                    ? colors.primarySoft
                                                    : colors.surfaceMuted,
                                                borderWidth: 1,
                                                borderColor: active
                                                    ? colors.primary
                                                    : colors.borderSubtle,
                                            }}
                                        >
                                            <Ionicons
                                                name={opt.icon}
                                                size={iconSizes.sm}
                                                color={
                                                    active ? colors.primary : colors.textSecondary
                                                }
                                            />
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color: active
                                                            ? colors.primaryDark
                                                            : colors.textMain,
                                                        fontWeight: active ? "700" : "500",
                                                    },
                                                ]}
                                            >
                                                {opt.label}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        <DatePickerField
                            label="Payment Date *"
                            value={paymentDate}
                            onChange={setPaymentDate}
                        />

                        <FormInput
                            label="Transaction Reference (Optional)"
                            value={referenceNumber}
                            onChangeText={setReferenceNumber}
                            placeholder="UPI ref, UTR, or cash voucher number"
                        />

                        <FormInput
                            label="Notes (Optional)"
                            value={notes}
                            onChangeText={setNotes}
                            placeholder="Optional payment note"
                            multiline
                        />
                    </View>

                    {/* Optional Approved Advance Link when ADVANCE_PAYMENT */}
                    {paymentType === "ADVANCE_PAYMENT" && approvedAdvances.length > 0 ? (
                        <View
                            className="mt-4 gap-2.5 p-4"
                            style={[
                                shadows.card,
                                {
                                    borderRadius: borderRadius.xl,
                                    backgroundColor: colors.surface,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                },
                            ]}
                        >
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Link Approved Advance (Optional)
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Select an approved advance request to disburse against, or leave
                                unselected for direct advance payout.
                            </Text>
                            {approvedAdvances.map((adv) => {
                                const cap = Number(adv.approved_amount ?? adv.requested_amount);
                                const rem = Math.max(0, cap - Number(adv.disbursed_amount));
                                const selected = selectedAdvanceId === adv.id;
                                return (
                                    <Pressable
                                        key={adv.id}
                                        onPress={() => {
                                            setSelectedAdvanceId(selected ? "" : adv.id);
                                            if (!selected && rem > 0) {
                                                setAmount(rem.toFixed(2));
                                            }
                                            setIdempotencyKey(generateIdempotencyKey("pay"));
                                        }}
                                        className="flex-row items-center justify-between p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: selected
                                                ? colors.primarySoft
                                                : colors.surfaceMuted,
                                            borderWidth: 1,
                                            borderColor: selected
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        }}
                                    >
                                        <View className="flex-1">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                Approved {formatCurrency(cap, currency)}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                Remaining to disburse:{" "}
                                                {formatCurrency(rem, currency)}
                                            </Text>
                                        </View>
                                        <Ionicons
                                            name={selected ? "checkmark-circle" : "ellipse-outline"}
                                            size={iconSizes.md}
                                            color={selected ? colors.primary : colors.textSecondary}
                                        />
                                    </Pressable>
                                );
                            })}
                        </View>
                    ) : null}

                    {/* Allocation Mode for Wage / Salary Payments */}
                    {isAllocatableType && unpaidEntries.length > 0 ? (
                        <View
                            className="mt-4 gap-3 p-4"
                            style={[
                                shadows.card,
                                {
                                    borderRadius: borderRadius.xl,
                                    backgroundColor: colors.surface,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                },
                            ]}
                        >
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Wage Allocation
                            </Text>
                            <View className="flex-row gap-2">
                                <Pressable
                                    onPress={() => setAllocationMode("FIFO")}
                                    className="flex-1 items-center py-2"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor:
                                            allocationMode === "FIFO"
                                                ? colors.primary
                                                : colors.surfaceMuted,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            {
                                                color:
                                                    allocationMode === "FIFO"
                                                        ? "#FFFFFF"
                                                        : colors.textMain,
                                                fontWeight: "700",
                                            },
                                        ]}
                                    >
                                        FIFO (Oldest First)
                                    </Text>
                                </Pressable>
                                <Pressable
                                    onPress={() => setAllocationMode("SELECTED")}
                                    className="flex-1 items-center py-2"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor:
                                            allocationMode === "SELECTED"
                                                ? colors.primary
                                                : colors.surfaceMuted,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            {
                                                color:
                                                    allocationMode === "SELECTED"
                                                        ? "#FFFFFF"
                                                        : colors.textMain,
                                                fontWeight: "700",
                                            },
                                        ]}
                                    >
                                        Select Entries
                                    </Text>
                                </Pressable>
                            </View>

                            {allocationMode === "SELECTED" ? (
                                <View className="gap-2">
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        Selected unpaid total:{" "}
                                        <Text
                                            style={{ color: colors.primaryDark, fontWeight: "700" }}
                                        >
                                            {formatCurrency(selectedEntriesTotal, currency)}
                                        </Text>
                                    </Text>
                                    {unpaidEntries.map((entry) => {
                                        const rem = Math.max(
                                            0,
                                            Number(entry.final_amount) - Number(entry.paid_amount),
                                        );
                                        const checked = selectedEntryIds.includes(entry.id);
                                        return (
                                            <Pressable
                                                key={entry.id}
                                                onPress={() => toggleEntrySelection(entry.id)}
                                                className="flex-row items-center justify-between p-3"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: checked
                                                        ? colors.primarySoft
                                                        : colors.surfaceMuted,
                                                    borderWidth: 1,
                                                    borderColor: checked
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <View className="flex-1">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain },
                                                        ]}
                                                    >
                                                        {formatReadableDate(entry.earning_date)} ·{" "}
                                                        {entry.wage_type}
                                                    </Text>
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: colors.textSecondary },
                                                        ]}
                                                    >
                                                        Earned{" "}
                                                        {formatCurrency(
                                                            entry.final_amount,
                                                            currency,
                                                        )}{" "}
                                                        · Unpaid {formatCurrency(rem, currency)}
                                                    </Text>
                                                </View>
                                                <Ionicons
                                                    name={checked ? "checkbox" : "square-outline"}
                                                    size={iconSizes.md}
                                                    color={
                                                        checked
                                                            ? colors.primary
                                                            : colors.textSecondary
                                                    }
                                                />
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            ) : (
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Automatically allocates to the oldest unpaid wage entries first.
                                </Text>
                            )}
                        </View>
                    ) : null}

                    {formError ? (
                        <View
                            className="mt-4 p-3"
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

                    <View className="mt-5">
                        <PrimaryButton
                            label="Review & Confirm Payment"
                            icon="checkmark-done-outline"
                            loading={createPaymentMutation.isPending}
                            onPress={handleReviewBeforeSubmit}
                        />
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>

            <ConfirmationDialog
                visible={showConfirm}
                title="Confirm Payment"
                message={[
                    `Employee: ${selectedEmployee?.full_name ?? overview?.employee.full_name ?? "Selected employee"}`,
                    `Amount: ${formatCurrency(Number(amount || 0), currency)}`,
                    `Type: ${PAYMENT_TYPE_LABELS[paymentType]}`,
                    `Method: ${PAYMENT_METHOD_LABELS[paymentMethod]}`,
                    `Date: ${formatReadableDate(paymentDate)}`,
                    referenceNumber.trim() ? `Ref: ${referenceNumber.trim()}` : "",
                    isAllocatableType
                        ? `Allocation: ${allocationMode === "FIFO" ? "FIFO (Oldest First)" : `${selectedEntryIds.length} selected entry(ies)`}`
                        : "",
                ]
                    .filter(Boolean)
                    .join("\n")}
                confirmLabel="Confirm & Pay"
                loading={createPaymentMutation.isPending}
                onConfirm={() => createPaymentMutation.mutate()}
                onCancel={() => setShowConfirm(false)}
            />
        </SafeAreaView>
    );
}
