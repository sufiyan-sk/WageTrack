import {
    ApiClientError,
    apiRequest,
    apiRequestWithRefresh,
    appendImageField,
} from "@/lib/httpClient";

import type {
    AuthUserProfile,
    LoginResponse,
    OnboardingBranchesData,
    OnboardingCompanyDetails,
    OnboardingStatusResponse,
    OTPPurpose,
    RegisterResponse,
    UploadImageFile,
    VerifyOTPResponse,
} from "./types";

export { ApiClientError };

export const authApi = {
    registerWithEmail(email: string): Promise<RegisterResponse> {
        return apiRequest<RegisterResponse>("/api/v1/auth/register/", {
            method: "POST",
            body: { email },
        });
    },

    resendOtp(email: string, purpose: OTPPurpose): Promise<{ detail: string }> {
        return apiRequest<{ detail: string }>("/api/v1/auth/resend-otp/", {
            method: "POST",
            body: { email, purpose },
        });
    },

    verifyOtp(email: string, otp: string, purpose: OTPPurpose): Promise<VerifyOTPResponse> {
        return apiRequest<VerifyOTPResponse>("/api/v1/auth/verify-otp/", {
            method: "POST",
            body: { email, otp, purpose },
        });
    },

    setOnboardingPassword(onboardingToken: string, password: string): Promise<{ detail: string }> {
        return apiRequest<{ detail: string }>("/api/v1/auth/set-password/", {
            method: "POST",
            token: onboardingToken,
            body: { password },
        });
    },

    loginWithPassword(email: string, password: string, companyId?: string): Promise<LoginResponse> {
        return apiRequest<LoginResponse>("/api/v1/auth/login/", {
            method: "POST",
            body: {
                email,
                password,
                ...(companyId ? { company_id: companyId } : {}),
            },
        });
    },

    forgotPassword(email: string): Promise<{ detail: string }> {
        return apiRequest<{ detail: string }>("/api/v1/auth/forgot-password/", {
            method: "POST",
            body: { email },
        });
    },

    resetPassword(token: string, newPassword: string): Promise<{ detail: string }> {
        return apiRequest<{ detail: string }>("/api/v1/auth/reset-password/", {
            method: "POST",
            body: { token, new_password: newPassword },
        });
    },

    getMe(): Promise<AuthUserProfile> {
        return apiRequestWithRefresh<AuthUserProfile>("/api/v1/auth/me/");
    },

    logout(refreshToken: string): Promise<{ detail: string }> {
        return apiRequestWithRefresh<{ detail: string }>("/api/v1/auth/logout/", {
            method: "POST",
            body: { refresh: refreshToken },
        });
    },

    getOnboardingStatus(onboardingToken: string): Promise<OnboardingStatusResponse> {
        return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/status/", {
            method: "GET",
            token: onboardingToken,
        });
    },

    async saveAdminDetails(
        onboardingToken: string,
        data: {
            first_name: string;
            last_name: string;
            phone: string;
            profile_image_file?: UploadImageFile | null;
        },
    ): Promise<OnboardingStatusResponse> {
        if (data.profile_image_file) {
            const formData = new FormData();
            formData.append("first_name", data.first_name);
            formData.append("last_name", data.last_name);
            formData.append("phone", data.phone);
            await appendImageField(formData, "profile_image", data.profile_image_file, "profile");
            return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/admin-details/", {
                method: "POST",
                token: onboardingToken,
                body: formData,
                isMultipart: true,
            });
        }

        return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/admin-details/", {
            method: "POST",
            token: onboardingToken,
            body: {
                first_name: data.first_name,
                last_name: data.last_name,
                phone: data.phone,
            },
        });
    },

    async saveCompanyDetails(
        onboardingToken: string,
        data: OnboardingCompanyDetails,
    ): Promise<OnboardingStatusResponse> {
        if (data.logo_file) {
            const formData = new FormData();
            formData.append("company_name", data.company_name);
            formData.append("industry", data.industry ?? "");
            formData.append("phone", data.phone);
            formData.append("email", data.email ?? "");
            formData.append("address", data.address);
            formData.append("country", data.country);
            formData.append("state", data.state);
            formData.append("city", data.city);
            formData.append("postal_code", data.postal_code);
            formData.append("timezone", data.timezone);
            formData.append("currency_code", data.currency_code);
            await appendImageField(formData, "logo", data.logo_file, "company_logo");
            return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/company-details/", {
                method: "POST",
                token: onboardingToken,
                body: formData,
                isMultipart: true,
            });
        }

        const { logo_file: _omit, ...jsonBody } = data;
        return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/company-details/", {
            method: "POST",
            token: onboardingToken,
            body: jsonBody,
        });
    },

    saveBranches(
        onboardingToken: string,
        data: OnboardingBranchesData,
    ): Promise<OnboardingStatusResponse> {
        return apiRequest<OnboardingStatusResponse>("/api/v1/onboarding/branches/", {
            method: "POST",
            token: onboardingToken,
            body: data,
        });
    },

    completeOnboarding(
        onboardingToken: string,
        idempotencyKey: string,
    ): Promise<LoginResponse & { branches_count?: number }> {
        return apiRequest<LoginResponse & { branches_count?: number }>(
            "/api/v1/onboarding/complete/",
            {
                method: "POST",
                token: onboardingToken,
                body: { idempotency_key: idempotencyKey },
                extraHeaders: { "Idempotency-Key": idempotencyKey },
            },
        );
    },
};
