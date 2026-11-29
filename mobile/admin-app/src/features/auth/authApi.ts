import { Platform } from "react-native";

import { env } from "@/lib/env";

import { tokenStorage } from "./tokenStorage";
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

export class ApiClientError extends Error {
    status: number;
    code: string;
    details: Record<string, string[]> | null;

    constructor(
        message: string,
        status: number,
        code = "API_ERROR",
        details: Record<string, string[]> | null = null,
    ) {
        super(message);
        this.name = "ApiClientError";
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

async function parseJsonSafe(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function extractApiError(status: number, payload: unknown): ApiClientError {
    if (payload && typeof payload === "object" && "error" in payload) {
        const errObj = (payload as { error?: Record<string, unknown> }).error;
        const code = typeof errObj?.code === "string" ? errObj.code : "API_ERROR";
        const details =
            errObj?.details && typeof errObj.details === "object"
                ? (errObj.details as Record<string, string[]>)
                : null;

        let message = typeof errObj?.message === "string" ? errObj.message : "Request failed.";
        if (details) {
            const firstKey = Object.keys(details)[0];
            const firstMsgs = firstKey ? details[firstKey] : undefined;
            if (Array.isArray(firstMsgs) && firstMsgs[0]) {
                message = String(firstMsgs[0]);
            }
        }
        return new ApiClientError(message, status, code, details);
    }
    return new ApiClientError(`Request failed with status ${status}`, status);
}

async function request<T>(
    path: string,
    options: {
        method?: "GET" | "POST" | "PATCH";
        body?: unknown;
        token?: string | null;
        companyId?: string | null;
        isMultipart?: boolean;
        extraHeaders?: Record<string, string>;
    } = {},
): Promise<T> {
    const headers: Record<string, string> = {
        Accept: "application/json",
        ...(options.extraHeaders ?? {}),
    };

    if (!options.isMultipart && options.body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
    }
    if (options.companyId) {
        headers["X-Company-ID"] = options.companyId;
    }

    const fetchInit: RequestInit = {
        method: options.method ?? "GET",
        headers,
    };

    if (options.body !== undefined) {
        fetchInit.body = options.isMultipart
            ? (options.body as FormData)
            : JSON.stringify(options.body);
    }

    const response = await fetch(`${env.apiUrl}${path}`, fetchInit);
    const payload = await parseJsonSafe(response);

    if (!response.ok) {
        throw extractApiError(response.status, payload);
    }

    return payload as T;
}

async function requestWithAuthRefresh<T>(
    path: string,
    options: {
        method?: "GET" | "POST" | "PATCH";
        body?: unknown;
        isMultipart?: boolean;
        extraHeaders?: Record<string, string>;
    } = {},
): Promise<T> {
    const tokens = await tokenStorage.getTokens();
    try {
        return await request<T>(path, {
            ...options,
            token: tokens.access,
            companyId: tokens.companyId,
        });
    } catch (err) {
        if (err instanceof ApiClientError && err.status === 401 && tokens.refresh) {
            const refreshed = await request<{ access: string; refresh: string }>(
                "/api/v1/auth/refresh/",
                {
                    method: "POST",
                    body: { refresh: tokens.refresh },
                },
            );
            await tokenStorage.saveSessionTokens(
                refreshed.access,
                refreshed.refresh,
                tokens.companyId,
            );
            return request<T>(path, {
                ...options,
                token: refreshed.access,
                companyId: tokens.companyId,
            });
        }
        throw err;
    }
}

function resolveImageMeta(
    image: UploadImageFile,
    fallbackBaseName: string,
): { name: string; type: string } {
    const rawType = image.mimeType || image.file?.type || "image/jpeg";
    const type = rawType.startsWith("image/") ? rawType : "image/jpeg";
    const ext = type.split("/")[1]?.replace("jpeg", "jpg").replace("+xml", "") || "jpg";
    const providedName = image.fileName?.trim();
    const name = providedName || `${fallbackBaseName}.${ext}`;
    return { name, type };
}

async function appendImageField(
    formData: FormData,
    fieldName: string,
    image: UploadImageFile,
    fallbackBaseName: string,
): Promise<void> {
    const { name, type } = resolveImageMeta(image, fallbackBaseName);
    if (Platform.OS === "web") {
        if (image.file) {
            formData.append(fieldName, image.file, name);
            return;
        }
        const response = await fetch(image.uri);
        const rawBlob = await response.blob();
        const resolvedType = rawBlob.type?.startsWith("image/") ? rawBlob.type : type;
        const blob =
            rawBlob.type === resolvedType ? rawBlob : new Blob([rawBlob], { type: resolvedType });
        formData.append(fieldName, blob, name);
        return;
    }

    formData.append(fieldName, {
        uri: image.uri,
        name,
        type,
    } as unknown as Blob);
}

export const authApi = {
    registerWithEmail(email: string): Promise<RegisterResponse> {
        return request<RegisterResponse>("/api/v1/auth/register/", {
            method: "POST",
            body: { email },
        });
    },

    resendOtp(email: string, purpose: OTPPurpose): Promise<{ detail: string }> {
        return request<{ detail: string }>("/api/v1/auth/resend-otp/", {
            method: "POST",
            body: { email, purpose },
        });
    },

    verifyOtp(email: string, otp: string, purpose: OTPPurpose): Promise<VerifyOTPResponse> {
        return request<VerifyOTPResponse>("/api/v1/auth/verify-otp/", {
            method: "POST",
            body: { email, otp, purpose },
        });
    },

    setOnboardingPassword(onboardingToken: string, password: string): Promise<{ detail: string }> {
        return request<{ detail: string }>("/api/v1/auth/set-password/", {
            method: "POST",
            token: onboardingToken,
            body: { password },
        });
    },

    loginWithPassword(email: string, password: string, companyId?: string): Promise<LoginResponse> {
        return request<LoginResponse>("/api/v1/auth/login/", {
            method: "POST",
            body: {
                email,
                password,
                ...(companyId ? { company_id: companyId } : {}),
            },
        });
    },

    forgotPassword(email: string): Promise<{ detail: string }> {
        return request<{ detail: string }>("/api/v1/auth/forgot-password/", {
            method: "POST",
            body: { email },
        });
    },

    resetPassword(token: string, newPassword: string): Promise<{ detail: string }> {
        return request<{ detail: string }>("/api/v1/auth/reset-password/", {
            method: "POST",
            body: { token, new_password: newPassword },
        });
    },

    getMe(): Promise<AuthUserProfile> {
        return requestWithAuthRefresh<AuthUserProfile>("/api/v1/auth/me/");
    },

    logout(refreshToken: string): Promise<{ detail: string }> {
        return requestWithAuthRefresh<{ detail: string }>("/api/v1/auth/logout/", {
            method: "POST",
            body: { refresh: refreshToken },
        });
    },

    getOnboardingStatus(onboardingToken: string): Promise<OnboardingStatusResponse> {
        return request<OnboardingStatusResponse>("/api/v1/onboarding/status/", {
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
            return request<OnboardingStatusResponse>("/api/v1/onboarding/admin-details/", {
                method: "POST",
                token: onboardingToken,
                body: formData,
                isMultipart: true,
            });
        }

        return request<OnboardingStatusResponse>("/api/v1/onboarding/admin-details/", {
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
            return request<OnboardingStatusResponse>("/api/v1/onboarding/company-details/", {
                method: "POST",
                token: onboardingToken,
                body: formData,
                isMultipart: true,
            });
        }

        const { logo_file: _omit, ...jsonBody } = data;
        return request<OnboardingStatusResponse>("/api/v1/onboarding/company-details/", {
            method: "POST",
            token: onboardingToken,
            body: jsonBody,
        });
    },

    saveBranches(
        onboardingToken: string,
        data: OnboardingBranchesData,
    ): Promise<OnboardingStatusResponse> {
        return request<OnboardingStatusResponse>("/api/v1/onboarding/branches/", {
            method: "POST",
            token: onboardingToken,
            body: data,
        });
    },

    completeOnboarding(
        onboardingToken: string,
        idempotencyKey: string,
    ): Promise<LoginResponse & { branches_count?: number }> {
        return request<LoginResponse & { branches_count?: number }>(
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
