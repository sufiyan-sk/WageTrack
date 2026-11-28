import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    ConfirmationDialog,
    FormInput,
    PaymentCard,
    PrimaryButton,
    SecondaryButton,
    SummaryCard,
} from "@/components";
import { DEV_EMPLOYEES, DEV_PAYMENTS } from "@/data/devSampleData";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

const PAYMENT_METHODS = ["UPI", "Cash", "Bank Transfer"] as const;

export default function PaymentPreviewScreen() {
    const employee = DEV_EMPLOYEES[2]!; // Vikram Patel: Earned ₹700, Paid ₹400, Due ₹300 (Scenario A)
    const [amount, setAmount] = useState("300");
    const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("UPI");
    const [reference, setReference] = useState("UPI#558291");
    const [notes, setNotes] = useState("Settling remaining ₹300 daily wage balance");
    const [confirmMode, setConfirmMode] = useState<null | "pay" | "advance" | "reverse">(null);

    const numericAmount = Number(amount);
    const amountError =
        amount.trim().length === 0
            ? "Enter an amount to preview validation."
            : Number.isNaN(numericAmount) || numericAmount <= 0
              ? "Amount must be greater than zero."
              : undefined;

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <ScrollView
                className="flex-1"
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: spacing.bottomNavClearance,
                }}
                showsVerticalScrollIndicator={false}
            >
                <AppHeader
                    title="Payments & Advances"
                    subtitle={`${employee.name} · Static UI Preview`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "receipt-outline",
                            accessibilityLabel: "Wage summary",
                            onPress: () => router.push("/wages"),
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText="SCENARIO A PREVIEW"
                    title="Outstanding Wage Balance"
                    heroValue={employee.outstandingAmount}
                    subtitle={`${employee.name} · ${employee.branches[0]}`}
                    metrics={[
                        { label: "Earned", value: employee.earnedTotal },
                        { label: "Already Paid", value: employee.paidTotal },
                        { label: "After This Pay", value: amountError ? "--" : "₹0" },
                    ]}
                />

                {/* Payment Form Card */}
                <View
                    className="mt-5 gap-4 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Disbursement Details
                    </Text>

                    <FormInput
                        label="Payment Amount"
                        value={amount}
                        onChangeText={setAmount}
                        prefixText="₹"
                        placeholder="0.00"
                        keyboardType="decimal-pad"
                        helperText="Supports partial payments, full payments, or salary advances"
                        {...(amountError ? { error: amountError } : {})}
                    />

                    <View className="gap-2">
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textMain, fontWeight: "600" },
                            ]}
                        >
                            Payment Method
                        </Text>
                        <View className="flex-row gap-2">
                            {PAYMENT_METHODS.map((item) => {
                                const active = item === method;
                                return (
                                    <Pressable
                                        key={item}
                                        onPress={() => setMethod(item)}
                                        className="flex-1 items-center py-2.5"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: active
                                                ? colors.primarySoft
                                                : colors.surfaceMuted,
                                            borderWidth: 1.5,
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
                                            {item}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>

                    <FormInput
                        label="Reference Number (Optional)"
                        value={reference}
                        onChangeText={setReference}
                        icon="document-text-outline"
                        placeholder="UPI Ref / Voucher / NEFT ID"
                    />

                    <FormInput
                        label="Notes"
                        value={notes}
                        onChangeText={setNotes}
                        multiline
                        placeholder="Add payment note or advance purpose..."
                    />

                    <PrimaryButton
                        label={`Record ₹${amount || "0"} Payment`}
                        icon="checkmark-circle-outline"
                        disabled={Boolean(amountError)}
                        onPress={() => setConfirmMode("pay")}
                    />

                    <SecondaryButton
                        label="Issue as Salary Advance Instead"
                        icon="cash-outline"
                        disabled={Boolean(amountError)}
                        onPress={() => setConfirmMode("advance")}
                    />
                </View>

                <Text style={[typography.sectionTitle, { color: colors.textMain, marginTop: 22 }]}>
                    Recent Payment History
                </Text>

                <View className="mt-3 gap-3">
                    {DEV_PAYMENTS.map((pay) => (
                        <PaymentCard
                            key={pay.id}
                            title={pay.title}
                            employeeName={pay.employeeName}
                            dateLabel={pay.dateLabel}
                            methodLabel={pay.methodLabel}
                            referenceLabel={pay.referenceLabel}
                            amountLabel={pay.amountLabel}
                            status={pay.status}
                            onReversePress={() => setConfirmMode("reverse")}
                        />
                    ))}
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="payments"
                onSelect={navigateToPreviewTab}
            />

            <ConfirmationDialog
                visible={confirmMode !== null}
                tone={confirmMode === "reverse" ? "danger" : "primary"}
                title={
                    confirmMode === "reverse"
                        ? "Reverse Payment Transaction?"
                        : confirmMode === "advance"
                          ? "Confirm Salary Advance?"
                          : "Confirm Wage Payment?"
                }
                message={
                    confirmMode === "reverse"
                        ? "Reversing a transaction creates an immutable counter-entry and restores the employee's unpaid balance. (UI preview only)"
                        : `Preview confirmation for ${method} disbursement of ₹${amount || "0"} to ${employee.name}. No API call is sent in Stage 3.`
                }
                confirmLabel={confirmMode === "reverse" ? "Reverse Entry" : "Confirm"}
                onConfirm={() => setConfirmMode(null)}
                onCancel={() => setConfirmMode(null)}
            />
        </SafeAreaView>
    );
}
