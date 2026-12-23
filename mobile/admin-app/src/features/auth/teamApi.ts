import { apiRequest, apiRequestWithRefresh } from "@/lib/httpClient";

import type {
    CompanyAdminMember,
    CompanyInvitationItem,
    InvitableAdminRole,
    InvitationPreviewResponse,
    LoginResponse,
    TeamOverviewResponse,
} from "./types";

export const teamApi = {
    listTeam(): Promise<TeamOverviewResponse> {
        return apiRequestWithRefresh<TeamOverviewResponse>("/api/v1/company/admins/");
    },

    inviteAdmin(payload: {
        full_name: string;
        email: string;
        phone?: string;
        role: InvitableAdminRole;
        permissions?: string[];
    }): Promise<CompanyInvitationItem> {
        return apiRequestWithRefresh<CompanyInvitationItem>("/api/v1/company/admins/invite/", {
            method: "POST",
            body: payload,
        });
    },

    resendInvitation(invitationId: string): Promise<CompanyInvitationItem> {
        return apiRequestWithRefresh<CompanyInvitationItem>(
            `/api/v1/company/invitations/${invitationId}/resend/`,
            { method: "POST", body: {} },
        );
    },

    revokeInvitation(invitationId: string): Promise<CompanyInvitationItem> {
        return apiRequestWithRefresh<CompanyInvitationItem>(
            `/api/v1/company/invitations/${invitationId}/revoke/`,
            { method: "POST", body: {} },
        );
    },

    updateAdminMembership(
        membershipId: string,
        payload: { role?: InvitableAdminRole; permissions?: string[] },
    ): Promise<CompanyAdminMember> {
        return apiRequestWithRefresh<CompanyAdminMember>(
            `/api/v1/company/admins/${membershipId}/`,
            {
                method: "PATCH",
                body: payload,
            },
        );
    },

    suspendAdmin(membershipId: string, reason = ""): Promise<CompanyAdminMember> {
        return apiRequestWithRefresh<CompanyAdminMember>(
            `/api/v1/company/admins/${membershipId}/suspend/`,
            {
                method: "POST",
                body: { reason },
            },
        );
    },

    reactivateAdmin(membershipId: string): Promise<CompanyAdminMember> {
        return apiRequestWithRefresh<CompanyAdminMember>(
            `/api/v1/company/admins/${membershipId}/reactivate/`,
            {
                method: "POST",
                body: {},
            },
        );
    },

    removeAdmin(membershipId: string, reason = ""): Promise<CompanyAdminMember> {
        return apiRequestWithRefresh<CompanyAdminMember>(
            `/api/v1/company/admins/${membershipId}/remove/`,
            {
                method: "POST",
                body: { reason },
            },
        );
    },

    transferOwnership(
        targetMembershipId: string,
        password: string,
    ): Promise<{
        detail: string;
        new_owner: CompanyAdminMember;
        previous_owner: CompanyAdminMember;
    }> {
        return apiRequestWithRefresh("/api/v1/company/transfer-ownership/", {
            method: "POST",
            body: { target_membership_id: targetMembershipId, password },
        });
    },

    previewInvitation(token: string): Promise<InvitationPreviewResponse> {
        const qs = new URLSearchParams({ token: token.trim() }).toString();
        return apiRequest<InvitationPreviewResponse>(`/api/v1/invitations/preview/?${qs}`);
    },

    acceptInvitation(
        payload: {
            token: string;
            password?: string;
            full_name?: string;
            phone?: string;
        },
        authToken?: string | null,
    ): Promise<LoginResponse> {
        return apiRequest<LoginResponse>("/api/v1/invitations/accept/", {
            method: "POST",
            ...(authToken ? { token: authToken } : {}),
            body: payload,
        });
    },
};
