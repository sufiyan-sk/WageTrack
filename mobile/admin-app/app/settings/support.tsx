import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    FormInput,
    LoadingState,
    PrimaryButton,
    StatusBadge,
} from "@/components";
import { ApiClientError } from "@/features/auth/authApi";
import { supportApi } from "@/features/auth/supportApi";
import type { BugSeverity, SupportReportType, UploadImageFile } from "@/features/auth/types";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

const FAQ_ITEMS = [
    {
        q: "How do multiple admins log in to the same company?",
        a: "Open Settings -> Admin Users & Permissions and send an invitation email. Each admin logs in with their own credentials and assigned permissions.",
    },
    {
        q: "How are advances recovered from salary?",
        a: "Advances stay separate from earned salary and automatically appear as recoverable balance during Payroll Preview & Finalization.",
    },
    {
        q: "Can a suspended admin still access data with old tokens?",
        a: "No. Suspending or updating permissions immediately bumps membership version and revokes active company sessions on the server.",
    },
];

export default function SupportSettingsScreen() {
    const params = useLocalSearchParams<{ tab?: string }>();
    const queryClient = useQueryClient();
    const { colors } = useTheme();

    const [reportType, setReportType] = useState<SupportReportType>(
        params.tab === "feature" ? "FEATURE" : "BUG",
    );
    const [showFaqOnly, setShowFaqOnly] = useState(params.tab === "faq");
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [severity, setSeverity] = useState<BugSeverity>("MEDIUM");
    const [attachmentFile, setAttachmentFile] = useState<UploadImageFile | null>(null);
    const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    useEffect(() => {
        if (params.tab === "feature") {
            setReportType("FEATURE");
            setShowFaqOnly(false);
        } else if (params.tab === "bug") {
            setReportType("BUG");
            setShowFaqOnly(false);
        } else if (params.tab === "faq") {
            setShowFaqOnly(true);
        }
    }, [params.tab]);

    const reportsQuery = useQuery({
        queryKey: ["support", "reports"],
        queryFn: () => supportApi.listReports(),
    });

    const submitMutation = useMutation({
        mutationFn: () =>
            supportApi.createReport({
                report_type: reportType,
                title,
                description,
                category: reportType === "BUG" ? "MOBILE_APP" : "PRODUCT_FEEDBACK",
                ...(reportType === "BUG" ? { severity } : {}),
                attachment_file: attachmentFile,
                app_version: Constants.expoConfig?.version ?? "1.0.0",
                os_info: `${Platform.OS} ${Platform.Version}`,
                current_screen: "SupportSettingsScreen",
            }),
        onSuccess: async (created) => {
            setTitle("");
            setDescription("");
            setAttachmentFile(null);
            setFeedback({
                tone: "success",
                text: `Submitted (${created.report_code}). Thank you for helping improve WageTrack!`,
            });
            await queryClient.invalidateQueries({ queryKey: ["support", "reports"] });
        },
        onError: (err) => {
            setFeedback({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not submit report.",
            });
        },
    });

    const pickScreenshot = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 0.75,
        });
        const asset = res.assets?.[0];
        if (!res.canceled && asset) {
            setAttachmentFile({
                uri: asset.uri,
                fileName: asset.fileName ?? null,
                mimeType: asset.mimeType ?? null,
                file: (asset as { file?: Blob | null }).file ?? null,
            });
        }
    };

    const handleSubmit = () => {
        setFeedback(null);
        if (!title.trim() || !description.trim()) {
            setFeedback({ tone: "error", text: "Enter both a title and description." });
            return;
        }
        submitMutation.mutate();
    };

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <KeyboardAvoidingView
                className="flex-1"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{
                        paddingHorizontal: spacing.screenHorizontal,
                        paddingBottom: 36,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <AppHeader
                        title="Help & Feedback"
                        subtitle="Bug reports, feature ideas & answers"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    <View className="mb-3 flex-row gap-2">
                        {(
                            [
                                { key: "report", label: "Report / Feedback" },
                                { key: "faq", label: "Help & FAQ" },
                            ] as const
                        ).map((t) => {
                            const selected = t.key === "faq" ? showFaqOnly : !showFaqOnly;
                            return (
                                <TouchableOpacity
                                    key={t.key}
                                    onPress={() => setShowFaqOnly(t.key === "faq")}
                                    className="flex-1 items-center py-2.5"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: selected ? colors.primary : colors.surface,
                                        borderWidth: 1,
                                        borderColor: selected
                                            ? colors.primary
                                            : colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.bodyMedium,
                                            {
                                                color: selected
                                                    ? colors.textOnPrimary
                                                    : colors.textSecondary,
                                            },
                                        ]}
                                    >
                                        {t.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {showFaqOnly ? (
                        <View className="gap-3">
                            {FAQ_ITEMS.map((item) => (
                                <View
                                    key={item.q}
                                    className="p-4"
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
                                    <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                        {item.q}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.body,
                                            { color: colors.textSecondary, marginTop: 6 },
                                        ]}
                                    >
                                        {item.a}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    ) : (
                        <>
                            <View
                                className="gap-3.5 p-4"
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
                                <View className="flex-row gap-2">
                                    {(
                                        [
                                            { type: "BUG", label: "Report Bug" },
                                            { type: "FEATURE", label: "Feature Idea" },
                                            { type: "FEEDBACK", label: "Feedback" },
                                        ] as const
                                    ).map((opt) => {
                                        const active = reportType === opt.type;
                                        return (
                                            <TouchableOpacity
                                                key={opt.type}
                                                onPress={() => setReportType(opt.type)}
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
                                                    {opt.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                {feedback ? (
                                    <View
                                        className="p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor:
                                                feedback.tone === "success"
                                                    ? colors.successSoft
                                                    : colors.dangerSoft,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                {
                                                    color:
                                                        feedback.tone === "success"
                                                            ? colors.success
                                                            : colors.danger,
                                                },
                                            ]}
                                        >
                                            {feedback.text}
                                        </Text>
                                    </View>
                                ) : null}

                                <FormInput
                                    label="Title *"
                                    value={title}
                                    onChangeText={setTitle}
                                    placeholder={
                                        reportType === "BUG"
                                            ? "Short summary of the bug"
                                            : "What improvement would help your team?"
                                    }
                                />
                                <FormInput
                                    label="Details *"
                                    value={description}
                                    onChangeText={setDescription}
                                    multiline
                                    placeholder="Describe steps or details..."
                                />

                                {reportType === "BUG" ? (
                                    <View>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary, marginBottom: 6 },
                                            ]}
                                        >
                                            Severity
                                        </Text>
                                        <View className="flex-row gap-2">
                                            {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const).map(
                                                (sev) => {
                                                    const active = severity === sev;
                                                    return (
                                                        <TouchableOpacity
                                                            key={sev}
                                                            onPress={() => setSeverity(sev)}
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
                                                                {sev}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    );
                                                },
                                            )}
                                        </View>
                                    </View>
                                ) : null}

                                <TouchableOpacity
                                    onPress={() => void pickScreenshot()}
                                    activeOpacity={0.8}
                                    className="flex-row items-center gap-2 self-start px-3.5 py-2"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Ionicons
                                        name="attach-outline"
                                        size={16}
                                        color={colors.primaryDark}
                                    />
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.primaryDark, fontWeight: "700" },
                                        ]}
                                    >
                                        {attachmentFile
                                            ? "Screenshot Attached (Tap to change)"
                                            : "Attach Screenshot (Optional)"}
                                    </Text>
                                </TouchableOpacity>

                                <PrimaryButton
                                    label="Submit"
                                    size="md"
                                    loading={submitMutation.isPending}
                                    onPress={handleSubmit}
                                />
                            </View>

                            {/* Recent Submissions */}
                            <View className="mt-4 gap-2.5">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Your Submissions
                                </Text>
                                {reportsQuery.isLoading ? (
                                    <LoadingState count={2} />
                                ) : (reportsQuery.data?.results ?? []).length === 0 ? (
                                    <Text
                                        style={[typography.caption, { color: colors.textSecondary }]}
                                    >
                                        No bug reports or feedback submitted yet.
                                    </Text>
                                ) : (
                                    (reportsQuery.data?.results ?? []).map((item) => (
                                        <View
                                            key={item.id}
                                            className="p-3.5"
                                            style={[
                                                shadows.card,
                                                {
                                                    borderRadius: borderRadius.lg,
                                                    backgroundColor: colors.surface,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                },
                                            ]}
                                        >
                                            <View className="flex-row items-center justify-between gap-2">
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.primaryDark,
                                                            fontWeight: "700",
                                                        },
                                                    ]}
                                                >
                                                    {item.report_code}
                                                </Text>
                                                <StatusBadge label={item.status} tone="primary" />
                                            </View>
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.textMain, marginTop: 4 },
                                                ]}
                                            >
                                                {item.title}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 2 },
                                                ]}
                                                numberOfLines={2}
                                            >
                                                {item.description}
                                            </Text>
                                        </View>
                                    ))
                                )}
                            </View>
                        </>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
