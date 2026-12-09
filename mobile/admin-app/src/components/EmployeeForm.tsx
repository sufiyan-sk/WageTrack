import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { z } from "zod";

import type { UploadImageFile } from "@/features/auth/types";
import type { BranchItem, PaymentSchedule } from "@/features/company/types";
import type {
    EmployeeDetailData,
    EmployeeWritePayload,
    EmploymentStatus,
} from "@/features/employees/types";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

import { FormInput } from "./FormInput";
import { PrimaryButton } from "./PrimaryButton";

const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const employeeSchema = z.object({
    employee_code: z.string().trim().max(32, "Max 32 characters."),
    full_name: z.string().trim().min(2, "Full name is required."),
    phone: z
        .string()
        .trim()
        .refine(
            (val) => PHONE_REGEX.test(val.replace(/[\s\-()]/g, "")),
            "Enter a valid phone number (e.g. +919820144120).",
        ),
    email: z.string().trim().email("Enter a valid email address.").or(z.literal("")),
    address: z.string().trim(),
    joining_date: z.string().trim().regex(DATE_REGEX, "Use YYYY-MM-DD date format."),
    designation: z.string().trim(),
    department: z.string().trim(),
    emergency_contact_name: z.string().trim(),
    emergency_contact_phone: z
        .string()
        .trim()
        .refine(
            (val) => val === "" || PHONE_REGEX.test(val.replace(/[\s\-()]/g, "")),
            "Enter a valid emergency contact phone.",
        ),
    emergency_contact_relation: z.string().trim(),
});

type EmployeeFormValues = z.infer<typeof employeeSchema>;

const STATUS_OPTIONS: { value: EmploymentStatus; label: string }[] = [
    { value: "ACTIVE", label: "Active" },
    { value: "INACTIVE", label: "Inactive" },
    { value: "TERMINATED", label: "Terminated" },
];

const SCHEDULE_OPTIONS: { value: PaymentSchedule; label: string }[] = [
    { value: "MONTHLY", label: "Monthly" },
    { value: "WEEKLY", label: "Weekly" },
    { value: "DAILY", label: "Daily" },
    { value: "BIWEEKLY", label: "Biweekly" },
    { value: "FLEXIBLE", label: "Flexible" },
];

function todayIso(): string {
    return new Date().toISOString().slice(0, 10);
}

export interface EmployeeFormProps {
    mode: "create" | "edit";
    branches: BranchItem[];
    initialValues?: EmployeeDetailData;
    submitLabel: string;
    onSubmit: (payload: EmployeeWritePayload) => Promise<void>;
}

export function EmployeeForm({
    mode,
    branches,
    initialValues,
    submitLabel,
    onSubmit,
}: EmployeeFormProps) {
    const activeBranches = branches.filter((b) => b.is_active);
    const defaultPrimary =
        initialValues?.primary_branch.id ?? activeBranches[0]?.id ?? branches[0]?.id ?? "";
    const initialExtraIds = (initialValues?.assigned_branches ?? [])
        .map((b) => b.id)
        .filter((id) => id !== defaultPrimary);

    const [primaryBranchId, setPrimaryBranchId] = useState<string>(defaultPrimary);
    const [extraBranchIds, setExtraBranchIds] = useState<string[]>(initialExtraIds);
    const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>(
        initialValues?.employment_status ?? "ACTIVE",
    );
    const [paymentSchedule, setPaymentSchedule] = useState<PaymentSchedule>(
        initialValues?.payment_schedule ?? "MONTHLY",
    );
    const [photoFile, setPhotoFile] = useState<UploadImageFile | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const {
        control,
        handleSubmit,
        setError,
        formState: { errors, isSubmitting },
    } = useForm<EmployeeFormValues>({
        resolver: zodResolver(employeeSchema),
        defaultValues: {
            employee_code: initialValues?.employee_code ?? "",
            full_name: initialValues?.full_name ?? "",
            phone: initialValues?.phone ?? "+91",
            email: initialValues?.email ?? "",
            address: initialValues?.address ?? "",
            joining_date: initialValues?.joining_date ?? todayIso(),
            designation: initialValues?.designation ?? "",
            department: initialValues?.department ?? "",
            emergency_contact_name: initialValues?.emergency_contact_name ?? "",
            emergency_contact_phone: initialValues?.emergency_contact_phone ?? "",
            emergency_contact_relation: initialValues?.emergency_contact_relation ?? "",
        },
    });

    const pickPhoto = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.75,
        });
        const asset = res.assets?.[0];
        if (!res.canceled && asset) {
            setPhotoFile({
                uri: asset.uri,
                fileName: asset.fileName ?? null,
                mimeType: asset.mimeType ?? null,
                file: (asset as { file?: Blob | null }).file ?? null,
            });
        }
    };

    const toggleExtraBranch = (branchId: string) => {
        if (branchId === primaryBranchId) return;
        setExtraBranchIds((prev) =>
            prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId],
        );
    };

    const selectPrimaryBranch = (branchId: string) => {
        setPrimaryBranchId(branchId);
        setExtraBranchIds((prev) => prev.filter((id) => id !== branchId));
    };

    const handleFormSubmit = async (values: EmployeeFormValues) => {
        if (!primaryBranchId) {
            setServerError("Select a primary branch before saving.");
            return;
        }
        setServerError(null);
        try {
            const payload: EmployeeWritePayload = {
                full_name: values.full_name.trim(),
                phone: values.phone.replace(/[\s\-()]/g, ""),
                email: values.email.trim(),
                address: values.address.trim(),
                joining_date: values.joining_date,
                designation: values.designation.trim(),
                department: values.department.trim(),
                primary_branch_id: primaryBranchId,
                branch_ids: extraBranchIds,
                employment_status: employmentStatus,
                payment_schedule: paymentSchedule,
                emergency_contact_name: values.emergency_contact_name.trim(),
                emergency_contact_phone: values.emergency_contact_phone
                    ? values.emergency_contact_phone.replace(/[\s\-()]/g, "")
                    : "",
                emergency_contact_relation: values.emergency_contact_relation.trim(),
                ...(values.employee_code.trim()
                    ? { employee_code: values.employee_code.trim().toUpperCase() }
                    : {}),
                ...(photoFile ? { profile_photo_file: photoFile } : {}),
            };
            await onSubmit(payload);
        } catch (err) {
            if (err instanceof ApiClientError) {
                if (err.details) {
                    const formFields: (keyof EmployeeFormValues)[] = [
                        "employee_code",
                        "full_name",
                        "phone",
                        "email",
                        "address",
                        "joining_date",
                        "designation",
                        "department",
                        "emergency_contact_name",
                        "emergency_contact_phone",
                        "emergency_contact_relation",
                    ];
                    for (const field of formFields) {
                        const fieldErrs = err.details[field];
                        if (Array.isArray(fieldErrs) && fieldErrs[0]) {
                            setError(field, { type: "server", message: String(fieldErrs[0]) });
                        }
                    }
                }
                setServerError(err.message);
            } else {
                setServerError("Could not save employee record.");
            }
        }
    };

    const handleInvalidSubmit = () => {
        setServerError("Please review the highlighted fields above.");
        scrollRef.current?.scrollTo({ y: 0, animated: true });
    };

    const previewUri = photoFile?.uri ?? initialValues?.profile_photo_url ?? null;

    return (
        <KeyboardAvoidingView
            className="flex-1"
            behavior={
                Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined
            }
        >
            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: 40,
                }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {/* Profile Photo Picker */}
                <TouchableOpacity
                    onPress={() => void pickPhoto()}
                    activeOpacity={0.85}
                    className="mb-4 flex-row items-center gap-3.5 p-3.5"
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
                    <View
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: 28,
                            backgroundColor: colors.primarySoft,
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                        }}
                    >
                        {previewUri ? (
                            <Image source={{ uri: previewUri }} style={{ width: 56, height: 56 }} />
                        ) : (
                            <Ionicons
                                name="camera-outline"
                                size={iconSizes.lg}
                                color={colors.primary}
                            />
                        )}
                    </View>
                    <View className="flex-1">
                        <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                            {previewUri ? "Profile Photo Selected" : "Add Employee Photo"}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            Optional · Used across attendance and employee profile
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={iconSizes.sm} color={colors.primary} />
                </TouchableOpacity>

                {serverError ? (
                    <View
                        className="mb-4 p-3"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor: colors.dangerSoft,
                        }}
                    >
                        <Text style={[typography.caption, { color: colors.danger }]}>
                            {serverError}
                        </Text>
                    </View>
                ) : null}

                {/* Basic Identity & Role */}
                <View
                    className="gap-4 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.primaryDark }]}>
                        Identity & Role
                    </Text>

                    <Controller
                        control={control}
                        name="full_name"
                        render={({ field: { onChange, value } }) => (
                            <FormInput
                                label="Full Name *"
                                value={value}
                                onChangeText={onChange}
                                placeholder="e.g. Karan Verma"
                                {...(errors.full_name?.message
                                    ? { error: errors.full_name.message }
                                    : {})}
                            />
                        )}
                    />

                    <View className="flex-row gap-3">
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="employee_code"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label={
                                            mode === "create"
                                                ? "Code (Auto if blank)"
                                                : "Employee Code *"
                                        }
                                        value={value}
                                        onChangeText={onChange}
                                        autoCapitalize="characters"
                                        placeholder="EMP-001"
                                        {...(errors.employee_code?.message
                                            ? { error: errors.employee_code.message }
                                            : {})}
                                    />
                                )}
                            />
                        </View>
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="joining_date"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label="Joining Date *"
                                        value={value}
                                        onChangeText={onChange}
                                        autoCapitalize="none"
                                        placeholder="YYYY-MM-DD"
                                        {...(errors.joining_date?.message
                                            ? { error: errors.joining_date.message }
                                            : {})}
                                    />
                                )}
                            />
                        </View>
                    </View>

                    <View className="flex-row gap-3">
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="designation"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label="Designation"
                                        value={value}
                                        onChangeText={onChange}
                                        placeholder="e.g. Electrician"
                                    />
                                )}
                            />
                        </View>
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="department"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label="Department"
                                        value={value}
                                        onChangeText={onChange}
                                        placeholder="e.g. Operations"
                                    />
                                )}
                            />
                        </View>
                    </View>

                    <Controller
                        control={control}
                        name="phone"
                        render={({ field: { onChange, value } }) => (
                            <FormInput
                                label="Mobile Phone *"
                                value={value}
                                onChangeText={onChange}
                                keyboardType="phone-pad"
                                placeholder="+919820144120"
                                {...(errors.phone?.message ? { error: errors.phone.message } : {})}
                            />
                        )}
                    />

                    <Controller
                        control={control}
                        name="email"
                        render={({ field: { onChange, value } }) => (
                            <FormInput
                                label="Email (Optional)"
                                value={value}
                                onChangeText={onChange}
                                keyboardType="email-address"
                                autoCapitalize="none"
                                placeholder="worker@company.com"
                                {...(errors.email?.message ? { error: errors.email.message } : {})}
                            />
                        )}
                    />

                    <Controller
                        control={control}
                        name="address"
                        render={({ field: { onChange, value } }) => (
                            <FormInput
                                label="Residential Address"
                                value={value}
                                onChangeText={onChange}
                                multiline
                                placeholder="Street, area, city"
                            />
                        )}
                    />
                </View>

                {/* Branch Assignment */}
                <View
                    className="mt-4 gap-3 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.primaryDark }]}>
                        Branch Assignment
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Select primary branch *
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                        {activeBranches.map((branch) => {
                            const selected = branch.id === primaryBranchId;
                            return (
                                <TouchableOpacity
                                    key={branch.id}
                                    onPress={() => selectPrimaryBranch(branch.id)}
                                    activeOpacity={0.8}
                                    style={{
                                        paddingHorizontal: 14,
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
                                        {branch.name}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {activeBranches.length > 1 ? (
                        <>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textSecondary, marginTop: 4 },
                                ]}
                            >
                                Additional authorized branches (optional)
                            </Text>
                            <View className="flex-row flex-wrap gap-2">
                                {activeBranches
                                    .filter((b) => b.id !== primaryBranchId)
                                    .map((branch) => {
                                        const selected = extraBranchIds.includes(branch.id);
                                        return (
                                            <TouchableOpacity
                                                key={branch.id}
                                                onPress={() => toggleExtraBranch(branch.id)}
                                                activeOpacity={0.8}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: selected
                                                        ? colors.primarySoft
                                                        : colors.surface,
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
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                            fontWeight: selected ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {selected ? "✓ " : "+ "}
                                                    {branch.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                            </View>
                        </>
                    ) : null}
                </View>

                {/* Status & Payment Schedule */}
                <View
                    className="mt-4 gap-3 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.primaryDark }]}>
                        Employment & Pay Schedule
                    </Text>

                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Employment Status
                    </Text>
                    <View className="flex-row gap-2">
                        {STATUS_OPTIONS.map((opt) => {
                            const active = employmentStatus === opt.value;
                            return (
                                <TouchableOpacity
                                    key={opt.value}
                                    onPress={() => setEmploymentStatus(opt.value)}
                                    activeOpacity={0.8}
                                    className="flex-1 items-center py-2.5"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: active
                                            ? colors.primarySoft
                                            : colors.surfaceMuted,
                                        borderWidth: 1.2,
                                        borderColor: active ? colors.primary : colors.borderSubtle,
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
                                        {opt.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}
                    >
                        Payment Schedule
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                        {SCHEDULE_OPTIONS.map((opt) => {
                            const active = paymentSchedule === opt.value;
                            return (
                                <TouchableOpacity
                                    key={opt.value}
                                    onPress={() => setPaymentSchedule(opt.value)}
                                    activeOpacity={0.8}
                                    style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 7,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: active
                                            ? colors.primarySoft
                                            : colors.surfaceMuted,
                                        borderWidth: 1,
                                        borderColor: active ? colors.primary : colors.borderSubtle,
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
                                        {opt.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                {/* Emergency Contact */}
                <View
                    className="mt-4 gap-3 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.primaryDark }]}>
                        Emergency Contact (Optional)
                    </Text>

                    <View className="flex-row gap-3">
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="emergency_contact_name"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label="Contact Name"
                                        value={value}
                                        onChangeText={onChange}
                                        placeholder="e.g. Sunil Verma"
                                    />
                                )}
                            />
                        </View>
                        <View className="min-w-0 flex-1">
                            <Controller
                                control={control}
                                name="emergency_contact_relation"
                                render={({ field: { onChange, value } }) => (
                                    <FormInput
                                        label="Relation"
                                        value={value}
                                        onChangeText={onChange}
                                        placeholder="Spouse / Brother"
                                    />
                                )}
                            />
                        </View>
                    </View>

                    <Controller
                        control={control}
                        name="emergency_contact_phone"
                        render={({ field: { onChange, value } }) => (
                            <FormInput
                                label="Emergency Phone"
                                value={value}
                                onChangeText={onChange}
                                keyboardType="phone-pad"
                                placeholder="+919820144999"
                                {...(errors.emergency_contact_phone?.message
                                    ? { error: errors.emergency_contact_phone.message }
                                    : {})}
                            />
                        )}
                    />
                </View>

                {serverError ? (
                    <View
                        className="mt-4 p-3"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor: colors.dangerSoft,
                        }}
                    >
                        <Text style={[typography.caption, { color: colors.danger }]}>
                            {serverError}
                        </Text>
                    </View>
                ) : null}

                <View className="mt-4">
                    <PrimaryButton
                        label={submitLabel}
                        icon="checkmark-circle-outline"
                        loading={isSubmitting}
                        onPress={() => void handleSubmit(handleFormSubmit, handleInvalidSubmit)()}
                    />
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
