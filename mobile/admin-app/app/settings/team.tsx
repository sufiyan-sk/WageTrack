import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
    KeyboardAvoidingView,
    Modal,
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
    EmployeeAvatar,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
    type BadgeTone,
} from "@/components";
import { ApiClientError } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import {
    getEffectiveRole,
    getRoleLabel,
    hasPermission,
} from "@/features/auth/permissions";
import { teamApi } from "@/features/auth/teamApi";
import type {
    CompanyAdminMember,
    CompanyInvitationItem,
    InvitableAdminRole,
    PermissionMeta,
} from "@/features/auth/types";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

const INVITABLE_ROLES: InvitableAdminRole[] = ["ADMIN", "MANAGER", "ACCOUNTANT"];

function inviteTone(status: CompanyInvitationItem["status"]): BadgeTone {
    switch (status) {
        case "ACCEPTED":
            return "success";
        case "PENDING":
            return "warning";
        case "EXPIRED":
            return "neutral";
        case "REVOKED":
        default:
            return "danger";
    }
}

function groupPermissions(catalog: PermissionMeta[]): { group: string; items: PermissionMeta[] }[] {
    const map = new Map<string, PermissionMeta[]>();
    for (const item of catalog) {
        const list = map.get(item.group) ?? [];
        list.push(item);
        map.set(item.group, list);
    }
    return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
}

export default function TeamManagementScreen() {
    const queryClient = useQueryClient();
    const { user, refreshUser } = useAuth();
    const { colors, isDark } = useTheme();

    const effectiveRole = getEffectiveRole(user);
    const isOwner = effectiveRole === "COMPANY_OWNER";
    const canInvite = hasPermission(user, "admins.invite");
    const canManage = hasPermission(user, "admins.manage");

    const teamQuery = useQuery({
        queryKey: ["company", "team"],
        queryFn: () => teamApi.listTeam(),
    });

    const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);

    // Invite modal state
    const [inviteOpen, setInviteOpen] = useState(false);
    const [invName, setInvName] = useState("");
    const [invEmail, setInvEmail] = useState("");
    const [invPhone, setInvPhone] = useState("");
    const [invRole, setInvRole] = useState<InvitableAdminRole>("MANAGER");
    const [invPerms, setInvPerms] = useState<string[]>([]);
    const [inviteErr, setInviteErr] = useState<string | null>(null);

    // Edit member modal state
    const [editingAdmin, setEditingAdmin] = useState<CompanyAdminMember | null>(null);
    const [editRole, setEditRole] = useState<InvitableAdminRole>("ADMIN");
    const [editPerms, setEditPerms] = useState<string[]>([]);
    const [editErr, setEditErr] = useState<string | null>(null);

    // Confirmations
    const [confirmAction, setConfirmAction] = useState<
        | { type: "suspend"; admin: CompanyAdminMember }
        | { type: "reactivate"; admin: CompanyAdminMember }
        | { type: "remove"; admin: CompanyAdminMember }
        | { type: "revoke_invite"; invite: CompanyInvitationItem }
        | null
    >(null);

    // Ownership transfer modal
    const [transferOpen, setTransferOpen] = useState(false);
    const [transferTargetId, setTransferTargetId] = useState("");
    const [transferPassword, setTransferPassword] = useState("");
    const [transferErr, setTransferErr] = useState<string | null>(null);

    const data = teamQuery.data;
    const permissionGroups = useMemo(
        () => groupPermissions(data?.permissions_catalog ?? []),
        [data?.permissions_catalog],
    );

    const callerPermSet = useMemo(() => {
        if (isOwner) return null;
        return new Set(user?.active_membership?.permissions ?? []);
    }, [isOwner, user?.active_membership?.permissions]);

    const openInviteModal = () => {
        const defaultRole: InvitableAdminRole = "MANAGER";
        const defaults = data?.role_defaults?.[defaultRole] ?? [];
        const allowed = callerPermSet
            ? defaults.filter((p) => callerPermSet.has(p) && p !== "admins.manage")
            : defaults;
        setInvName("");
        setInvEmail("");
        setInvPhone("");
        setInvRole(defaultRole);
        setInvPerms(allowed);
        setInviteErr(null);
        setInviteOpen(true);
    };

    const handleInviteRoleSelect = (nextRole: InvitableAdminRole) => {
        setInvRole(nextRole);
        const defaults = data?.role_defaults?.[nextRole] ?? [];
        const allowed = callerPermSet
            ? defaults.filter((p) => callerPermSet.has(p) && p !== "admins.manage")
            : defaults;
        setInvPerms(allowed);
    };

    const openEditAdmin = (admin: CompanyAdminMember) => {
        if (!canManage || admin.role === "COMPANY_OWNER" || admin.user_id === user?.id) return;
        const safeRole: InvitableAdminRole =
            admin.role === "ADMIN" || admin.role === "MANAGER" || admin.role === "ACCOUNTANT"
                ? admin.role
                : "ADMIN";
        setEditingAdmin(admin);
        setEditRole(safeRole);
        setEditPerms(admin.permissions);
        setEditErr(null);
    };

    const togglePermission = (list: string[], setList: (next: string[]) => void, key: string) => {
        if (callerPermSet && (!callerPermSet.has(key) || key === "admins.manage")) return;
        if (list.includes(key)) {
            setList(list.filter((p) => p !== key));
        } else {
            setList([...list, key]);
        }
    };

    const inviteMutation = useMutation({
        mutationFn: () =>
            teamApi.inviteAdmin({
                full_name: invName.trim(),
                email: invEmail.trim().toLowerCase(),
                ...(invPhone.trim() ? { phone: invPhone.trim() } : {}),
                role: invRole,
                permissions: invPerms,
            }),
        onSuccess: async (created) => {
            setInviteOpen(false);
            setBanner({
                tone: "success",
                text: `Invitation sent to ${created.email}.`,
            });
            await queryClient.invalidateQueries({ queryKey: ["company", "team"] });
        },
        onError: (err) => {
            setInviteErr(err instanceof ApiClientError ? err.message : "Could not send invitation.");
        },
    });

    const updateAdminMutation = useMutation({
        mutationFn: () => {
            if (!editingAdmin) throw new Error("No admin selected.");
            return teamApi.updateAdminMembership(editingAdmin.id, {
                role: editRole,
                permissions: editPerms,
            });
        },
        onSuccess: async (updated) => {
            setEditingAdmin(null);
            setBanner({
                tone: "success",
                text: `Updated role & permissions for ${updated.full_name}.`,
            });
            await queryClient.invalidateQueries({ queryKey: ["company", "team"] });
        },
        onError: (err) => {
            setEditErr(err instanceof ApiClientError ? err.message : "Failed to update admin.");
        },
    });

    const adminLifecycleMutation = useMutation({
        mutationFn: async (
            action: NonNullable<typeof confirmAction>,
        ): Promise<string> => {
            switch (action.type) {
                case "suspend":
                    await teamApi.suspendAdmin(action.admin.id, "Suspended by administrator");
                    return `${action.admin.full_name} has been suspended.`;
                case "reactivate":
                    await teamApi.reactivateAdmin(action.admin.id);
                    return `${action.admin.full_name} access restored.`;
                case "remove":
                    await teamApi.removeAdmin(action.admin.id, "Removed from company team");
                    return `${action.admin.full_name} was removed from the company.`;
                case "revoke_invite":
                    await teamApi.revokeInvitation(action.invite.id);
                    return `Invitation for ${action.invite.email} revoked.`;
            }
        },
        onSuccess: async (message) => {
            setConfirmAction(null);
            setEditingAdmin(null);
            setBanner({ tone: "success", text: message });
            await queryClient.invalidateQueries({ queryKey: ["company", "team"] });
        },
        onError: (err) => {
            setConfirmAction(null);
            setBanner({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Action failed.",
            });
        },
    });

    const resendMutation = useMutation({
        mutationFn: (invitationId: string) => teamApi.resendInvitation(invitationId),
        onSuccess: async (inv) => {
            setBanner({ tone: "success", text: `Invitation resent to ${inv.email}.` });
            await queryClient.invalidateQueries({ queryKey: ["company", "team"] });
        },
        onError: (err) => {
            setBanner({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not resend invitation.",
            });
        },
    });

    const transferMutation = useMutation({
        mutationFn: () => teamApi.transferOwnership(transferTargetId, transferPassword),
        onSuccess: async (res) => {
            setTransferOpen(false);
            setTransferPassword("");
            setBanner({ tone: "success", text: res.detail });
            await Promise.all([
                refreshUser(),
                queryClient.invalidateQueries({ queryKey: ["company", "team"] }),
            ]);
        },
        onError: (err) => {
            setTransferErr(
                err instanceof ApiClientError ? err.message : "Ownership transfer failed.",
            );
        },
    });

    const activeTransferCandidates = useMemo(
        () =>
            (data?.admins ?? []).filter(
                (a) => a.is_active && a.status === "ACTIVE" && a.role !== "COMPANY_OWNER",
            ),
        [data?.admins],
    );

    const renderPermissionSelector = (selected: string[], setSelected: (next: string[]) => void) => (
        <View className="mt-2 gap-3">
            {permissionGroups.map((grp) => (
                <View
                    key={grp.group}
                    className="p-3"
                    style={{
                        borderRadius: borderRadius.lg,
                        backgroundColor: colors.background,
                    }}
                >
                    <Text
                        style={[
                            typography.caption,
                            { color: colors.primaryDark, fontWeight: "700", marginBottom: 6 },
                        ]}
                    >
                        {grp.group}
                    </Text>
                    {grp.items.map((perm) => {
                        const checked = selected.includes(perm.key);
                        const disabled =
                            Boolean(callerPermSet) &&
                            (!callerPermSet!.has(perm.key) || perm.key === "admins.manage");
                        return (
                            <View
                                key={perm.key}
                                className="flex-row items-center justify-between py-1.5"
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color: disabled ? colors.textMuted : colors.textMain,
                                            flex: 1,
                                            paddingRight: 8,
                                        },
                                    ]}
                                >
                                    {perm.label}
                                </Text>
                                <Switch
                                    value={checked}
                                    disabled={disabled}
                                    onValueChange={() => togglePermission(selected, setSelected, perm.key)}
                                    trackColor={{
                                        false: colors.borderSubtle,
                                        true: colors.primaryLight,
                                    }}
                                    thumbColor={
                                        checked ? colors.primary : isDark ? "#9D9AB5" : "#f4f3f4"
                                    }
                                />
                            </View>
                        );
                    })}
                </View>
            ))}
        </View>
    );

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
                    paddingBottom: 36,
                }}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={teamQuery.isRefetching && !teamQuery.isLoading}
                        onRefresh={() => void teamQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Admin Users"
                    subtitle="Manage roles, permissions & invitations"
                    showBack
                    onBackPress={() => router.back()}
                    actions={
                        canInvite
                            ? [
                                  {
                                      icon: "person-add-outline",
                                      accessibilityLabel: "Invite Admin",
                                      onPress: openInviteModal,
                                  },
                              ]
                            : []
                    }
                />

                {banner ? (
                    <View
                        className="mb-3 p-3.5"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor:
                                banner.tone === "success"
                                    ? colors.successSoft
                                    : colors.dangerSoft,
                        }}
                    >
                        <Text
                            style={[
                                typography.caption,
                                {
                                    color:
                                        banner.tone === "success"
                                            ? colors.success
                                            : colors.danger,
                                },
                            ]}
                        >
                            {banner.text}
                        </Text>
                    </View>
                ) : null}

                {canInvite ? (
                    <View className="mb-4">
                        <PrimaryButton
                            label="Invite New Administrator"
                            icon="person-add-outline"
                            size="md"
                            onPress={openInviteModal}
                        />
                    </View>
                ) : null}

                {teamQuery.isLoading ? (
                    <LoadingState count={4} />
                ) : teamQuery.error || !data ? (
                    <ErrorState
                        title="Could not load team"
                        message={
                            teamQuery.error instanceof ApiClientError
                                ? teamQuery.error.message
                                : "Unable to load company administrators."
                        }
                        onRetry={() => void teamQuery.refetch()}
                    />
                ) : (
                    <>
                        {/* Active / Suspended Admins */}
                        <Text
                            style={[
                                typography.sectionTitle,
                                { color: colors.textMain, marginBottom: 8 },
                            ]}
                        >
                            Administrators ({data.admins.length})
                        </Text>

                        <View className="gap-3">
                            {data.admins.map((admin) => {
                                const isSelf = admin.user_id === user?.id;
                                const canEditThis =
                                    canManage && admin.role !== "COMPANY_OWNER" && !isSelf;
                                return (
                                    <TouchableOpacity
                                        key={admin.id}
                                        activeOpacity={canEditThis ? 0.85 : 1}
                                        onPress={() => openEditAdmin(admin)}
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
                                        <View className="flex-row items-center gap-3">
                                            <EmployeeAvatar
                                                name={admin.full_name}
                                                {...(admin.profile_image_url
                                                    ? { imageUri: admin.profile_image_url }
                                                    : {})}
                                                size="md"
                                                statusColor={
                                                    admin.is_active ? colors.success : colors.danger
                                                }
                                            />
                                            <View className="flex-1">
                                                <View className="flex-row items-center gap-2">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain, flexShrink: 1 },
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {admin.full_name}
                                                        {isSelf ? " (You)" : ""}
                                                    </Text>
                                                    <StatusBadge
                                                        label={
                                                            admin.invitation_status === "REMOVED"
                                                                ? "Removed"
                                                                : admin.status === "ACTIVE"
                                                                  ? "Active"
                                                                  : "Suspended"
                                                        }
                                                        tone={admin.is_active ? "success" : "danger"}
                                                    />
                                                </View>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.textSecondary, marginTop: 2 },
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {admin.email}
                                                    {admin.phone ? ` · ${admin.phone}` : ""}
                                                </Text>
                                                <View className="mt-2 flex-row items-center gap-2">
                                                    <StatusBadge
                                                        label={getRoleLabel(admin.role)}
                                                        tone="primary"
                                                    />
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textMuted },
                                                        ]}
                                                    >
                                                        {admin.permissions.length} permissions
                                                    </Text>
                                                </View>
                                            </View>
                                            {canEditThis ? (
                                                <Ionicons
                                                    name="chevron-forward"
                                                    size={18}
                                                    color={colors.textMuted}
                                                />
                                            ) : null}
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* Invitations */}
                        <Text
                            style={[
                                typography.sectionTitle,
                                { color: colors.textMain, marginTop: 20, marginBottom: 8 },
                            ]}
                        >
                            Invitations ({data.invitations.length})
                        </Text>

                        {data.invitations.length === 0 ? (
                            <EmptyState
                                title="No invitations yet"
                                message="Invite an Office Manager, Accountant, or Admin to collaborate."
                            />
                        ) : (
                            <View className="gap-3">
                                {data.invitations.map((inv) => {
                                    const canResend =
                                        canInvite &&
                                        (inv.status === "PENDING" || inv.status === "EXPIRED");
                                    const canRevoke = canInvite && inv.status === "PENDING";
                                    return (
                                        <View
                                            key={inv.id}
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
                                            <View className="flex-row items-start justify-between gap-2">
                                                <View className="flex-1">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain },
                                                        ]}
                                                    >
                                                        {inv.full_name}
                                                    </Text>
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textSecondary, marginTop: 2 },
                                                        ]}
                                                    >
                                                        {inv.email} · {getRoleLabel(inv.role)}
                                                    </Text>
                                                </View>
                                                <StatusBadge
                                                    label={inv.status}
                                                    tone={inviteTone(inv.status)}
                                                />
                                            </View>
                                            {canResend || canRevoke ? (
                                                <View className="mt-3 flex-row gap-2">
                                                    {canResend ? (
                                                        <TouchableOpacity
                                                            onPress={() =>
                                                                resendMutation.mutate(inv.id)
                                                            }
                                                            className="flex-1 items-center py-2"
                                                            style={{
                                                                borderRadius: borderRadius.pill,
                                                                backgroundColor: colors.primarySoft,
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
                                                                Resend Invite
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ) : null}
                                                    {canRevoke ? (
                                                        <TouchableOpacity
                                                            onPress={() =>
                                                                setConfirmAction({
                                                                    type: "revoke_invite",
                                                                    invite: inv,
                                                                })
                                                            }
                                                            className="flex-1 items-center py-2"
                                                            style={{
                                                                borderRadius: borderRadius.pill,
                                                                backgroundColor: colors.dangerSoft,
                                                            }}
                                                        >
                                                            <Text
                                                                style={[
                                                                    typography.caption,
                                                                    {
                                                                        color: colors.danger,
                                                                        fontWeight: "700",
                                                                    },
                                                                ]}
                                                            >
                                                                Revoke
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ) : null}
                                                </View>
                                            ) : null}
                                        </View>
                                    );
                                })}
                            </View>
                        )}

                        {isOwner && activeTransferCandidates.length > 0 ? (
                            <View className="mt-6">
                                <SecondaryButton
                                    label="Transfer Company Ownership"
                                    icon="swap-horizontal-outline"
                                    tone="neutral"
                                    onPress={() => {
                                        setTransferTargetId(activeTransferCandidates[0]?.id ?? "");
                                        setTransferPassword("");
                                        setTransferErr(null);
                                        setTransferOpen(true);
                                    }}
                                />
                            </View>
                        ) : null}
                    </>
                )}
            </ScrollView>

            {/* Invite Admin Modal */}
            <Modal visible={inviteOpen} animationType="slide" onRequestClose={() => setInviteOpen(false)}>
                <SafeAreaView className="flex-1" style={{ backgroundColor: colors.background }}>
                    <KeyboardAvoidingView
                        className="flex-1"
                        behavior={Platform.OS === "ios" ? "padding" : "height"}
                    >
                        <ScrollView
                            contentContainerStyle={{
                                paddingHorizontal: spacing.screenHorizontal,
                                paddingBottom: 36,
                            }}
                            keyboardShouldPersistTaps="handled"
                        >
                            <AppHeader
                                title="Invite Admin"
                                subtitle="Assign role and granular access permissions"
                                showBack
                                onBackPress={() => setInviteOpen(false)}
                            />

                            {inviteErr ? (
                                <View
                                    className="mb-3 p-3"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: colors.dangerSoft,
                                    }}
                                >
                                    <Text style={[typography.caption, { color: colors.danger }]}>
                                        {inviteErr}
                                    </Text>
                                </View>
                            ) : null}

                            <View className="gap-3">
                                <FormInput
                                    label="Full Name *"
                                    value={invName}
                                    onChangeText={setInvName}
                                    placeholder="e.g. Priya Sharma"
                                />
                                <FormInput
                                    label="Email Address *"
                                    value={invEmail}
                                    onChangeText={setInvEmail}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    placeholder="priya@company.com"
                                />
                                <FormInput
                                    label="Phone Number (Optional)"
                                    value={invPhone}
                                    onChangeText={setInvPhone}
                                    keyboardType="phone-pad"
                                    placeholder="+919800000000"
                                />

                                <View>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary, marginBottom: 6 },
                                        ]}
                                    >
                                        Admin Role
                                    </Text>
                                    <View className="flex-row gap-2">
                                        {INVITABLE_ROLES.map((role) => {
                                            const active = invRole === role;
                                            return (
                                                <TouchableOpacity
                                                    key={role}
                                                    onPress={() => handleInviteRoleSelect(role)}
                                                    className="flex-1 items-center py-2.5"
                                                    style={{
                                                        borderRadius: borderRadius.md,
                                                        backgroundColor: active
                                                            ? colors.primarySoft
                                                            : colors.surface,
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
                                                        {getRoleLabel(role)}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </View>

                                <Text
                                    style={[
                                        typography.bodyMedium,
                                        { color: colors.textMain, marginTop: 4 },
                                    ]}
                                >
                                    Permissions ({invPerms.length} selected)
                                </Text>
                                {renderPermissionSelector(invPerms, setInvPerms)}

                                <View className="mt-3 gap-2">
                                    <PrimaryButton
                                        label="Send Invitation Email"
                                        loading={inviteMutation.isPending}
                                        onPress={() => {
                                            setInviteErr(null);
                                            if (!invName.trim() || !invEmail.trim()) {
                                                setInviteErr("Full name and email are required.");
                                                return;
                                            }
                                            inviteMutation.mutate();
                                        }}
                                    />
                                    <SecondaryButton
                                        label="Cancel"
                                        tone="neutral"
                                        onPress={() => setInviteOpen(false)}
                                    />
                                </View>
                            </View>
                        </ScrollView>
                    </KeyboardAvoidingView>
                </SafeAreaView>
            </Modal>

            {/* Edit Admin Role & Lifecycle Modal */}
            <Modal
                visible={editingAdmin !== null}
                animationType="slide"
                onRequestClose={() => setEditingAdmin(null)}
            >
                <SafeAreaView className="flex-1" style={{ backgroundColor: colors.background }}>
                    <ScrollView
                        contentContainerStyle={{
                            paddingHorizontal: spacing.screenHorizontal,
                            paddingBottom: 36,
                        }}
                    >
                        <AppHeader
                            title={editingAdmin?.full_name ?? "Manage Admin"}
                            subtitle={editingAdmin?.email ?? ""}
                            showBack
                            onBackPress={() => setEditingAdmin(null)}
                        />

                        {editErr ? (
                            <View
                                className="mb-3 p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.dangerSoft,
                                }}
                            >
                                <Text style={[typography.caption, { color: colors.danger }]}>
                                    {editErr}
                                </Text>
                            </View>
                        ) : null}

                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginBottom: 6 },
                            ]}
                        >
                            Role
                        </Text>
                        <View className="flex-row gap-2">
                            {INVITABLE_ROLES.map((role) => {
                                const active = editRole === role;
                                return (
                                    <TouchableOpacity
                                        key={role}
                                        onPress={() => {
                                            setEditRole(role);
                                            const defaults = data?.role_defaults?.[role] ?? [];
                                            setEditPerms(defaults);
                                        }}
                                        className="flex-1 items-center py-2.5"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: active
                                                ? colors.primarySoft
                                                : colors.surface,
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
                                            {getRoleLabel(role)}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text
                            style={[
                                typography.bodyMedium,
                                { color: colors.textMain, marginTop: 14 },
                            ]}
                        >
                            Granular Permissions ({editPerms.length})
                        </Text>
                        {renderPermissionSelector(editPerms, setEditPerms)}

                        <View className="mt-4 gap-2.5">
                            <PrimaryButton
                                label="Save Role & Permissions"
                                loading={updateAdminMutation.isPending}
                                onPress={() => updateAdminMutation.mutate()}
                            />
                            {editingAdmin ? (
                                editingAdmin.is_active ? (
                                    <SecondaryButton
                                        label="Suspend Admin Access"
                                        tone="danger"
                                        onPress={() =>
                                            setConfirmAction({
                                                type: "suspend",
                                                admin: editingAdmin,
                                            })
                                        }
                                    />
                                ) : (
                                    <SecondaryButton
                                        label="Reactivate Admin Access"
                                        tone="neutral"
                                        onPress={() =>
                                            setConfirmAction({
                                                type: "reactivate",
                                                admin: editingAdmin,
                                            })
                                        }
                                    />
                                )
                            ) : null}
                            {editingAdmin && editingAdmin.invitation_status !== "REMOVED" ? (
                                <SecondaryButton
                                    label="Remove Admin From Company"
                                    tone="danger"
                                    onPress={() =>
                                        setConfirmAction({
                                            type: "remove",
                                            admin: editingAdmin,
                                        })
                                    }
                                />
                            ) : null}
                        </View>
                    </ScrollView>
                </SafeAreaView>
            </Modal>

            {/* Ownership Transfer Modal */}
            <Modal
                visible={transferOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setTransferOpen(false)}
            >
                <View
                    className="flex-1 items-center justify-center px-5"
                    style={{ backgroundColor: colors.overlay }}
                >
                    <View
                        style={[
                            shadows.hero,
                            {
                                width: "100%",
                                maxWidth: 400,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                padding: 20,
                                gap: 12,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Transfer Company Ownership
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            Your role will become Company Admin and the selected administrator will
                            become the new Company Owner.
                        </Text>

                        {transferErr ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {transferErr}
                            </Text>
                        ) : null}

                        <View className="gap-2">
                            {activeTransferCandidates.map((cand) => {
                                const selected = cand.id === transferTargetId;
                                return (
                                    <TouchableOpacity
                                        key={cand.id}
                                        onPress={() => setTransferTargetId(cand.id)}
                                        className="flex-row items-center justify-between p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: selected
                                                ? colors.primarySoft
                                                : colors.background,
                                            borderWidth: 1,
                                            borderColor: selected
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.bodyMedium,
                                                { color: colors.textMain },
                                            ]}
                                        >
                                            {cand.full_name} ({getRoleLabel(cand.role)})
                                        </Text>
                                        <Ionicons
                                            name={selected ? "radio-button-on" : "radio-button-off"}
                                            size={18}
                                            color={selected ? colors.primary : colors.textMuted}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <FormInput
                            label="Confirm Your Password"
                            value={transferPassword}
                            onChangeText={setTransferPassword}
                            secureTextEntry
                            autoCapitalize="none"
                            placeholder="Enter current password"
                        />

                        <PrimaryButton
                            label="Confirm Ownership Transfer"
                            size="md"
                            loading={transferMutation.isPending}
                            onPress={() => {
                                setTransferErr(null);
                                if (!transferTargetId || !transferPassword) {
                                    setTransferErr("Select an admin and enter your password.");
                                    return;
                                }
                                transferMutation.mutate();
                            }}
                        />
                        <SecondaryButton
                            label="Cancel"
                            tone="neutral"
                            size="md"
                            onPress={() => setTransferOpen(false)}
                        />
                    </View>
                </View>
            </Modal>

            <ConfirmationDialog
                visible={confirmAction !== null}
                title={
                    confirmAction?.type === "suspend"
                        ? "Suspend Administrator?"
                        : confirmAction?.type === "reactivate"
                          ? "Reactivate Administrator?"
                          : confirmAction?.type === "remove"
                            ? "Remove Administrator?"
                            : "Revoke Invitation?"
                }
                message={
                    confirmAction?.type === "suspend"
                        ? `Suspend ${confirmAction.admin.full_name}? Their active company tokens will stop working immediately.`
                        : confirmAction?.type === "reactivate"
                          ? `Restore access for ${confirmAction.admin.full_name}?`
                          : confirmAction?.type === "remove"
                            ? `Remove ${confirmAction.admin.full_name} from this company?`
                            : `Revoke invitation for ${confirmAction?.invite.email ?? ""}?`
                }
                confirmLabel={
                    confirmAction?.type === "reactivate" ? "Reactivate" : "Confirm"
                }
                tone={confirmAction?.type === "reactivate" ? "primary" : "danger"}
                onCancel={() => setConfirmAction(null)}
                onConfirm={() => {
                    if (confirmAction) {
                        adminLifecycleMutation.mutate(confirmAction);
                    }
                }}
            />
        </SafeAreaView>
    );
}
