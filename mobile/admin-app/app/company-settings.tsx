import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    RefreshControl,
    ScrollView,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ConfirmationDialog,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { useAuth } from "@/features/auth/AuthContext";
import { hasPermission } from "@/features/auth/permissions";
import type { DateFormatOption } from "@/features/auth/types";
import { companyApi } from "@/features/company/companyApi";
import type { BranchItem } from "@/features/company/types";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, iconSizes, shadows, spacing, typography, useTheme } from "@/theme";

export default function CompanySettingsScreen() {
    const queryClient = useQueryClient();
    const { user, refreshUser, signOut } = useAuth();
    const { colors } = useTheme();
    const canManageCompany = hasPermission(user, "company.settings.manage");

    const companyQuery = useQuery({
        queryKey: ["company", "current"],
        queryFn: () => companyApi.getCurrentCompany(),
    });

    const branchesQuery = useQuery({
        queryKey: ["branches", "all"],
        queryFn: () => companyApi.listBranches({ page_size: 100 }),
    });

    // Company & policy form state
    const [name, setName] = useState("");
    const [industry, setIndustry] = useState("");
    const [companyPhone, setCompanyPhone] = useState("");
    const [companyEmail, setCompanyEmail] = useState("");
    const [companyAddress, setCompanyAddress] = useState("");
    const [timezone, setTimezone] = useState("Asia/Kolkata");
    const [currencyCode, setCurrencyCode] = useState("INR");
    const [dateFormat, setDateFormat] = useState<DateFormatOption>("DD/MM/YYYY");
    const [workHours, setWorkHours] = useState("8.00");
    const [workStart, setWorkStart] = useState("09:00:00");
    const [workEnd, setWorkEnd] = useState("18:00:00");
    const [lateGrace, setLateGrace] = useState("15");
    const [overtimeEnabled, setOvertimeEnabled] = useState(true);
    const [maxAdvanceRecoveryPct, setMaxAdvanceRecoveryPct] = useState("50.00");
    const [requirePaymentRef, setRequirePaymentRef] = useState(false);
    const [companyFeedback, setCompanyFeedback] = useState<{
        tone: "success" | "error";
        text: string;
    } | null>(null);

    // Branch modal/inline editor state
    const [editingBranch, setEditingBranch] = useState<BranchItem | "new" | null>(null);
    const [pendingToggleBranch, setPendingToggleBranch] = useState<BranchItem | null>(null);
    const [signOutConfirmVisible, setSignOutConfirmVisible] = useState(false);
    const [branchName, setBranchName] = useState("");
    const [branchCode, setBranchCode] = useState("");
    const [branchCity, setBranchCity] = useState("");
    const [branchState, setBranchState] = useState("");
    const [branchAddress, setBranchAddress] = useState("");
    const [branchFeedback, setBranchFeedback] = useState<string | null>(null);

    useEffect(() => {
        const c = companyQuery.data;
        if (!c) return;
        setName(c.name);
        setIndustry(c.industry ?? "");
        setCompanyPhone(c.phone ?? "");
        setCompanyEmail(c.email ?? "");
        setCompanyAddress(c.address ?? "");
        setTimezone(c.timezone);
        setCurrencyCode(c.currency_code);
        setDateFormat(c.settings?.date_format ?? "DD/MM/YYYY");
        setWorkHours(c.settings?.default_work_hours ?? "8.00");
        setWorkStart(c.attendance_policy?.work_start_time ?? "09:00:00");
        setWorkEnd(c.attendance_policy?.work_end_time ?? "18:00:00");
        setLateGrace(String(c.attendance_policy?.late_grace_minutes ?? 15));
        setOvertimeEnabled(c.attendance_policy?.overtime_enabled ?? true);
        setMaxAdvanceRecoveryPct(c.settings?.max_advance_recovery_percent ?? "50.00");
        setRequirePaymentRef(c.settings?.require_payment_reference ?? false);
    }, [companyQuery.data]);

    const saveCompanyMutation = useMutation({
        mutationFn: () =>
            companyApi.updateCurrentCompany({
                name: name.trim(),
                industry: industry.trim(),
                phone: companyPhone.trim(),
                email: companyEmail.trim(),
                address: companyAddress.trim(),
                timezone: timezone.trim(),
                currency_code: currencyCode.trim().toUpperCase(),
                settings: {
                    default_work_hours: workHours.trim() || "8.00",
                    max_advance_recovery_percent: maxAdvanceRecoveryPct.trim() || "50.00",
                    require_payment_reference: requirePaymentRef,
                    date_format: dateFormat,
                },
                attendance_policy: {
                    work_start_time: workStart.trim(),
                    work_end_time: workEnd.trim(),
                    late_grace_minutes: Math.max(0, Number(lateGrace) || 0),
                    overtime_enabled: overtimeEnabled,
                },
            }),
        onSuccess: async (updated) => {
            queryClient.setQueryData(["company", "current"], updated);
            await refreshUser();
            setCompanyFeedback({
                tone: "success",
                text: "Company profile and attendance policies saved.",
            });
        },
        onError: (err) => {
            setCompanyFeedback({
                tone: "error",
                text:
                    err instanceof ApiClientError
                        ? err.message
                        : "Failed to save company settings.",
            });
        },
    });

    const saveBranchMutation = useMutation({
        mutationFn: async () => {
            const payload = {
                name: branchName.trim(),
                ...(branchCode.trim() ? { code: branchCode.trim().toUpperCase() } : {}),
                city: branchCity.trim(),
                state: branchState.trim(),
                address: branchAddress.trim(),
            };
            if (editingBranch === "new") {
                return companyApi.createBranch(payload);
            }
            if (editingBranch && editingBranch !== null) {
                return companyApi.updateBranch(editingBranch.id, payload);
            }
            throw new Error("No branch selected.");
        },
        onSuccess: async () => {
            setEditingBranch(null);
            setBranchFeedback(null);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["branches"] }),
                queryClient.invalidateQueries({ queryKey: ["company"] }),
            ]);
        },
        onError: (err) => {
            setBranchFeedback(
                err instanceof ApiClientError ? err.message : "Could not save branch.",
            );
        },
    });

    const toggleBranchMutation = useMutation({
        mutationFn: (branch: BranchItem) =>
            companyApi.updateBranch(branch.id, { is_active: !branch.is_active }),
        onSuccess: async () => {
            setPendingToggleBranch(null);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["branches"] }),
                queryClient.invalidateQueries({ queryKey: ["company"] }),
                queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
            ]);
        },
        onError: () => {
            setPendingToggleBranch(null);
        },
    });

    const openBranchEditor = (branch: BranchItem | "new") => {
        setBranchFeedback(null);
        setEditingBranch(branch);
        if (branch === "new") {
            setBranchName("");
            setBranchCode("");
            setBranchCity("");
            setBranchState("");
            setBranchAddress("");
        } else {
            setBranchName(branch.name);
            setBranchCode(branch.code);
            setBranchCity(branch.city);
            setBranchState(branch.state);
            setBranchAddress(branch.address);
        }
    };

    const branches = branchesQuery.data?.results ?? [];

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
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={companyQuery.isRefetching || branchesQuery.isRefetching}
                            onRefresh={() => {
                                void companyQuery.refetch();
                                void branchesQuery.refetch();
                            }}
                            tintColor={colors.primary}
                        />
                    }
                >
                    <AppHeader
                        title="Company & Branches"
                        subtitle="Settings, policies & locations"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {companyQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : companyQuery.error ? (
                        <ErrorState
                            title="Could not load company"
                            message={
                                companyQuery.error instanceof ApiClientError
                                    ? companyQuery.error.message
                                    : "Check your connection and retry."
                            }
                            onRetry={() => void companyQuery.refetch()}
                        />
                    ) : (
                        <>
                            {/* Company Details & Policy Card */}
                            <View
                                className="gap-3.5 p-4"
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
                                    Company &amp; Regional Settings
                                </Text>

                                {!canManageCompany ? (
                                    <View
                                        className="p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.primaryDark },
                                            ]}
                                        >
                                            View-only mode. Contact your Company Owner for Company
                                            Settings edit permission.
                                        </Text>
                                    </View>
                                ) : null}

                                <FormInput
                                    label="Company Name *"
                                    value={name}
                                    onChangeText={setName}
                                    editable={canManageCompany}
                                />

                                <FormInput
                                    label="Industry / Business Type"
                                    value={industry}
                                    onChangeText={setIndustry}
                                    editable={canManageCompany}
                                    placeholder="e.g. Construction, Manufacturing"
                                />

                                <View className="flex-row gap-3">
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Company Phone"
                                            value={companyPhone}
                                            onChangeText={setCompanyPhone}
                                            editable={canManageCompany}
                                            keyboardType="phone-pad"
                                        />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Company Email"
                                            value={companyEmail}
                                            onChangeText={setCompanyEmail}
                                            editable={canManageCompany}
                                            autoCapitalize="none"
                                            keyboardType="email-address"
                                        />
                                    </View>
                                </View>

                                <FormInput
                                    label="Registered Address"
                                    value={companyAddress}
                                    onChangeText={setCompanyAddress}
                                    editable={canManageCompany}
                                />

                                <View className="flex-row gap-3">
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Currency Code *"
                                            value={currencyCode}
                                            onChangeText={setCurrencyCode}
                                            editable={canManageCompany}
                                            autoCapitalize="characters"
                                            placeholder="INR"
                                        />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Timezone *"
                                            value={timezone}
                                            onChangeText={setTimezone}
                                            editable={canManageCompany}
                                            autoCapitalize="none"
                                            placeholder="Asia/Kolkata"
                                        />
                                    </View>
                                </View>

                                <View>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary, marginBottom: 6 },
                                        ]}
                                    >
                                        Company Date Format
                                    </Text>
                                    <View className="flex-row gap-2">
                                        {(
                                            ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as DateFormatOption[]
                                        ).map((fmt) => {
                                            const active = dateFormat === fmt;
                                            return (
                                                <TouchableOpacity
                                                    key={fmt}
                                                    disabled={!canManageCompany}
                                                    onPress={() => setDateFormat(fmt)}
                                                    className="flex-1 items-center py-2"
                                                    style={{
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: active
                                                            ? colors.primarySoft
                                                            : colors.background,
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
                                                                fontWeight: "700",
                                                                color: active
                                                                    ? colors.primaryDark
                                                                    : colors.textSecondary,
                                                            },
                                                        ]}
                                                    >
                                                        {fmt}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </View>

                                <View className="flex-row gap-3">
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Work Start (HH:MM:SS)"
                                            value={workStart}
                                            onChangeText={setWorkStart}
                                            autoCapitalize="none"
                                        />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Work End (HH:MM:SS)"
                                            value={workEnd}
                                            onChangeText={setWorkEnd}
                                            autoCapitalize="none"
                                        />
                                    </View>
                                </View>

                                <View className="flex-row gap-3">
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Daily Work Hours"
                                            value={workHours}
                                            onChangeText={setWorkHours}
                                            keyboardType="decimal-pad"
                                        />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                        <FormInput
                                            label="Late Grace (mins)"
                                            value={lateGrace}
                                            onChangeText={setLateGrace}
                                            keyboardType="number-pad"
                                        />
                                    </View>
                                </View>

                                <View className="flex-row items-center justify-between pt-1">
                                    <Text style={[typography.body, { color: colors.textMain }]}>
                                        Enable Overtime Calculation
                                    </Text>
                                    <Switch
                                        value={overtimeEnabled}
                                        onValueChange={setOvertimeEnabled}
                                        trackColor={{
                                            false: colors.borderDefault,
                                            true: colors.primaryLight,
                                        }}
                                        thumbColor={
                                            overtimeEnabled ? colors.primary : colors.surface
                                        }
                                    />
                                </View>

                                <FormInput
                                    label="Max Advance Recovery per Payroll (%)"
                                    value={maxAdvanceRecoveryPct}
                                    onChangeText={setMaxAdvanceRecoveryPct}
                                    keyboardType="decimal-pad"
                                    placeholder="50.00"
                                />

                                <View className="flex-row items-center justify-between pt-1">
                                    <Text style={[typography.body, { color: colors.textMain }]}>
                                        Require Payment Reference #
                                    </Text>
                                    <Switch
                                        value={requirePaymentRef}
                                        onValueChange={setRequirePaymentRef}
                                        trackColor={{
                                            false: colors.borderDefault,
                                            true: colors.primaryLight,
                                        }}
                                        thumbColor={
                                            requirePaymentRef ? colors.primary : colors.surface
                                        }
                                    />
                                </View>

                                {companyFeedback ? (
                                    <View
                                        className="p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor:
                                                companyFeedback.tone === "success"
                                                    ? colors.successSoft
                                                    : colors.dangerSoft,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                {
                                                    color:
                                                        companyFeedback.tone === "success"
                                                            ? colors.successText
                                                            : colors.danger,
                                                },
                                            ]}
                                        >
                                            {companyFeedback.text}
                                        </Text>
                                    </View>
                                ) : null}

                                {canManageCompany ? (
                                    <PrimaryButton
                                        label="Save Company Settings"
                                        icon="save-outline"
                                        loading={saveCompanyMutation.isPending}
                                        onPress={() => {
                                            setCompanyFeedback(null);
                                            saveCompanyMutation.mutate();
                                        }}
                                    />
                                ) : null}
                            </View>

                            {/* Branch Management Section */}
                            <View className="mt-5 flex-row items-center justify-between">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Branches ({branches.length})
                                </Text>
                                {canManageCompany ? (
                                    <TouchableOpacity
                                        onPress={() => openBranchEditor("new")}
                                        activeOpacity={0.8}
                                        className="flex-row items-center gap-1 px-3 py-1.5"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Ionicons
                                            name="add-circle-outline"
                                            size={iconSizes.sm}
                                            color={colors.primary}
                                        />
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.primaryDark, fontWeight: "700" },
                                            ]}
                                        >
                                            Add Branch
                                        </Text>
                                    </TouchableOpacity>
                                ) : null}
                            </View>

                            {editingBranch ? (
                                <View
                                    className="mt-3 gap-3 p-4"
                                    style={[
                                        shadows.card,
                                        {
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.xl,
                                            borderWidth: 1.5,
                                            borderColor: colors.primary,
                                        },
                                    ]}
                                >
                                    <View className="flex-row items-center justify-between">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.primaryDark },
                                            ]}
                                        >
                                            {editingBranch === "new"
                                                ? "New Branch"
                                                : `Edit ${editingBranch.name}`}
                                        </Text>
                                        <TouchableOpacity onPress={() => setEditingBranch(null)}>
                                            <Ionicons
                                                name="close"
                                                size={iconSizes.md}
                                                color={colors.textSecondary}
                                            />
                                        </TouchableOpacity>
                                    </View>

                                    <FormInput
                                        label="Branch Name *"
                                        value={branchName}
                                        onChangeText={setBranchName}
                                        placeholder="e.g. Site Beta"
                                    />
                                    <View className="flex-row gap-3">
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="Code (Auto if blank)"
                                                value={branchCode}
                                                onChangeText={setBranchCode}
                                                autoCapitalize="characters"
                                                placeholder="BR-02"
                                            />
                                        </View>
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="City"
                                                value={branchCity}
                                                onChangeText={setBranchCity}
                                                placeholder="Pune"
                                            />
                                        </View>
                                    </View>
                                    <FormInput
                                        label="Address"
                                        value={branchAddress}
                                        onChangeText={setBranchAddress}
                                        placeholder="Street / Sector"
                                    />

                                    {branchFeedback ? (
                                        <Text
                                            style={[typography.caption, { color: colors.danger }]}
                                        >
                                            {branchFeedback}
                                        </Text>
                                    ) : null}

                                    <View className="flex-row gap-3">
                                        <View className="flex-1">
                                            <SecondaryButton
                                                label="Cancel"
                                                onPress={() => setEditingBranch(null)}
                                            />
                                        </View>
                                        <View className="flex-1">
                                            <PrimaryButton
                                                label="Save Branch"
                                                loading={saveBranchMutation.isPending}
                                                onPress={() => saveBranchMutation.mutate()}
                                            />
                                        </View>
                                    </View>
                                </View>
                            ) : null}

                            <View className="mt-3 gap-3">
                                {branches.map((branch) => (
                                    <View
                                        key={branch.id}
                                        className="p-4"
                                        style={[
                                            shadows.card,
                                            {
                                                backgroundColor: colors.surface,
                                                borderRadius: borderRadius.lg,
                                                borderWidth: 1,
                                                borderColor: colors.borderSubtle,
                                            },
                                        ]}
                                    >
                                        <View className="flex-row items-center justify-between gap-2">
                                            <View className="flex-1">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {branch.name} · {branch.code}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.textSecondary,
                                                            marginTop: 2,
                                                        },
                                                    ]}
                                                >
                                                    {[branch.city, branch.state]
                                                        .filter(Boolean)
                                                        .join(", ") ||
                                                        branch.address ||
                                                        "No address"}{" "}
                                                    · {branch.employees_count} staff
                                                </Text>
                                            </View>
                                            <StatusBadge
                                                label={branch.is_active ? "Active" : "Inactive"}
                                                tone={branch.is_active ? "success" : "warning"}
                                            />
                                        </View>

                                        {canManageCompany ? (
                                            <View className="mt-3 flex-row items-center gap-2.5">
                                                <TouchableOpacity
                                                    onPress={() => openBranchEditor(branch)}
                                                    style={{
                                                        paddingHorizontal: 12,
                                                        paddingVertical: 6,
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: colors.primarySoft,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: colors.primaryDark },
                                                        ]}
                                                    >
                                                        Edit
                                                    </Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    disabled={toggleBranchMutation.isPending}
                                                    onPress={() => setPendingToggleBranch(branch)}
                                                    style={{
                                                        paddingHorizontal: 12,
                                                        paddingVertical: 6,
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: branch.is_active
                                                            ? colors.warningSoft
                                                            : colors.successSoft,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            {
                                                                color: branch.is_active
                                                                    ? colors.warning
                                                                    : colors.successText,
                                                            },
                                                        ]}
                                                    >
                                                        {branch.is_active
                                                            ? "Deactivate"
                                                            : "Activate"}
                                                    </Text>
                                                </TouchableOpacity>
                                            </View>
                                        ) : null}
                                    </View>
                                ))}
                            </View>

                            {/* Signed-in Admin Account & Sign Out */}
                            <View
                                className="mt-6 gap-3 p-4"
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
                                    Admin Account
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Signed in as{" "}
                                    <Text style={{ color: colors.textMain, fontWeight: "600" }}>
                                        {user?.full_name || "Admin"}
                                    </Text>
                                    {user?.email ? ` (${user.email})` : ""}
                                </Text>
                                <SecondaryButton
                                    label="Sign Out"
                                    icon="log-out-outline"
                                    tone="danger"
                                    onPress={() => setSignOutConfirmVisible(true)}
                                />
                            </View>
                        </>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>

            <ConfirmationDialog
                visible={pendingToggleBranch !== null}
                title={
                    pendingToggleBranch?.is_active
                        ? `Deactivate ${pendingToggleBranch.name}?`
                        : `Activate ${pendingToggleBranch?.name ?? "branch"}?`
                }
                message={
                    pendingToggleBranch?.is_active
                        ? "Deactivated branches will no longer appear for new attendance or employee assignments."
                        : "Activated branches become available immediately for employee assignments and attendance."
                }
                confirmLabel={pendingToggleBranch?.is_active ? "Deactivate" : "Activate"}
                tone={pendingToggleBranch?.is_active ? "danger" : "primary"}
                loading={toggleBranchMutation.isPending}
                onConfirm={() => {
                    if (pendingToggleBranch) {
                        toggleBranchMutation.mutate(pendingToggleBranch);
                    }
                }}
                onCancel={() => setPendingToggleBranch(null)}
            />

            <ConfirmationDialog
                visible={signOutConfirmVisible}
                title="Sign Out of WageTrack?"
                message="You will need to log in again to access your company workspace."
                confirmLabel="Sign Out"
                tone="danger"
                onConfirm={() => {
                    setSignOutConfirmVisible(false);
                    void signOut();
                }}
                onCancel={() => setSignOutConfirmVisible(false)}
            />
        </SafeAreaView>
    );
}
