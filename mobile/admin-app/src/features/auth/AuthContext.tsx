import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { ApiClientError, setOnSessionExpired } from "@/lib/httpClient";
import { queryClient } from "@/lib/queryClient";

import { authApi } from "./authApi";
import { tokenStorage } from "./tokenStorage";
import type {
    AuthUserProfile,
    CompanyMembershipSummary,
    LoginResponse,
    OnboardingStatusResponse,
} from "./types";

export type AuthGateStatus =
    | "loading"
    | "connection_error"
    | "unauthenticated"
    | "onboarding"
    | "needs_company_selection"
    | "authenticated";

interface AuthContextValue {
    status: AuthGateStatus;
    bootstrapError: string | null;
    user: AuthUserProfile | null;
    memberships: CompanyMembershipSummary[];
    activeCompanyId: string | null;
    onboardingToken: string | null;
    onboardingStatus: OnboardingStatusResponse | null;
    justCompletedOnboarding: boolean;
    retryBootstrap: () => Promise<void>;
    loginWithPassword: (email: string, password: string) => Promise<LoginResponse>;
    selectCompany: (companyId: string) => Promise<void>;
    completeAuthenticatedSession: (response: LoginResponse) => Promise<void>;
    startOnboardingSession: (token: string) => Promise<OnboardingStatusResponse>;
    refreshOnboardingStatus: () => Promise<OnboardingStatusResponse | null>;
    completeOnboardingSession: (response: LoginResponse) => Promise<void>;
    finishSuccessTransition: () => void;
    refreshUser: () => Promise<void>;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<AuthGateStatus>("loading");
    const [bootstrapError, setBootstrapError] = useState<string | null>(null);
    const [user, setUser] = useState<AuthUserProfile | null>(null);
    const [memberships, setMemberships] = useState<CompanyMembershipSummary[]>([]);
    const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
    const [onboardingToken, setOnboardingToken] = useState<string | null>(null);
    const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatusResponse | null>(null);
    const [justCompletedOnboarding, setJustCompletedOnboarding] = useState(false);

    const runBootstrap = useCallback(async (isMounted: () => boolean = () => true) => {
        setStatus("loading");
        setBootstrapError(null);
        try {
            const stored = await tokenStorage.getTokens();
            if (stored.access || stored.refresh) {
                const me = await authApi.getMe();
                if (!isMounted()) return;
                const list = me.memberships ?? (me.company ? [me.company] : []);
                setUser(me);
                setMemberships(list);
                if (!stored.companyId && list.length > 1) {
                    setActiveCompanyId(null);
                    setStatus("needs_company_selection");
                    return;
                }
                setActiveCompanyId(stored.companyId ?? me.company?.id ?? list[0]?.id ?? null);
                setStatus("authenticated");
                return;
            }

            if (stored.onboarding) {
                const ob = await authApi.getOnboardingStatus(stored.onboarding);
                if (!isMounted()) return;
                setOnboardingToken(stored.onboarding);
                setOnboardingStatus(ob);
                setStatus("onboarding");
                return;
            }

            if (isMounted()) setStatus("unauthenticated");
        } catch (err) {
            const isAuthRejection =
                err instanceof ApiClientError && (err.status === 401 || err.status === 403);
            if (isAuthRejection) {
                await tokenStorage.clearAll();
                if (isMounted()) {
                    setUser(null);
                    setOnboardingToken(null);
                    setOnboardingStatus(null);
                    setStatus("unauthenticated");
                }
                return;
            }

            if (isMounted()) {
                setBootstrapError(
                    err instanceof ApiClientError
                        ? err.message
                        : "Unable to restore session. Check your network and retry.",
                );
                setStatus("connection_error");
            }
        }
    }, []);

    useEffect(() => {
        let mounted = true;
        void runBootstrap(() => mounted);
        return () => {
            mounted = false;
        };
    }, [runBootstrap]);

    useEffect(() => {
        setOnSessionExpired(() => {
            queryClient.clear();
            setUser(null);
            setMemberships([]);
            setActiveCompanyId(null);
            setOnboardingToken(null);
            setOnboardingStatus(null);
            setJustCompletedOnboarding(false);
            setStatus("unauthenticated");
        });
        return () => {
            setOnSessionExpired(null);
        };
    }, []);

    const retryBootstrap = useCallback(async () => {
        await runBootstrap();
    }, [runBootstrap]);

    const loginWithPassword = useCallback(async (email: string, password: string) => {
        const res = await authApi.loginWithPassword(email, password);
        if (res.onboarding_required && res.onboarding_token) {
            await tokenStorage.saveOnboardingToken(res.onboarding_token);
            const ob = await authApi.getOnboardingStatus(res.onboarding_token);
            setOnboardingToken(res.onboarding_token);
            setOnboardingStatus(ob);
            setUser(res.user);
            setStatus("onboarding");
            return res;
        }

        if (!res.access || !res.refresh) {
            throw new Error("Missing authentication tokens from server.");
        }

        const firstCompanyId = res.memberships[0]?.id ?? res.user.company?.id ?? null;
        await tokenStorage.saveSessionTokens(
            res.access,
            res.refresh,
            res.requires_company_selection ? null : firstCompanyId,
        );
        setUser(res.user);
        setMemberships(res.memberships);

        if (res.requires_company_selection) {
            setActiveCompanyId(null);
            setStatus("needs_company_selection");
        } else {
            setActiveCompanyId(firstCompanyId);
            setStatus("authenticated");
        }
        return res;
    }, []);

    const selectCompany = useCallback(async (companyId: string) => {
        const res = await authApi.switchCompany(companyId);
        if (!res.access || !res.refresh) {
            throw new Error("Missing authentication tokens for selected workspace.");
        }
        await tokenStorage.saveSessionTokens(res.access, res.refresh, companyId);
        queryClient.clear();
        setUser(res.user);
        setMemberships(res.memberships);
        setActiveCompanyId(companyId);
        setStatus("authenticated");
    }, []);

    const completeAuthenticatedSession = useCallback(async (res: LoginResponse) => {
        if (!res.access || !res.refresh) {
            throw new Error("Missing authentication tokens from server.");
        }
        const companyId =
            res.user.company?.id ?? (res.requires_company_selection ? null : res.memberships[0]?.id ?? null);
        await tokenStorage.saveSessionTokens(res.access, res.refresh, companyId);
        queryClient.clear();
        setOnboardingToken(null);
        setOnboardingStatus(null);
        setUser(res.user);
        setMemberships(res.memberships);
        if (res.requires_company_selection && !companyId) {
            setActiveCompanyId(null);
            setStatus("needs_company_selection");
        } else {
            setActiveCompanyId(companyId);
            setStatus("authenticated");
        }
    }, []);

    const startOnboardingSession = useCallback(async (token: string) => {
        await tokenStorage.saveOnboardingToken(token);
        const ob = await authApi.getOnboardingStatus(token);
        setOnboardingToken(token);
        setOnboardingStatus(ob);
        setStatus("onboarding");
        return ob;
    }, []);

    const refreshOnboardingStatus = useCallback(async () => {
        if (!onboardingToken) return null;
        const ob = await authApi.getOnboardingStatus(onboardingToken);
        setOnboardingStatus(ob);
        return ob;
    }, [onboardingToken]);

    const completeOnboardingSession = useCallback(async (response: LoginResponse) => {
        if (!response.access || !response.refresh) {
            throw new Error("Missing session tokens after onboarding completion.");
        }
        const companyId = response.memberships[0]?.id ?? response.user.company?.id ?? null;
        await tokenStorage.saveSessionTokens(response.access, response.refresh, companyId);
        setOnboardingToken(null);
        setOnboardingStatus(null);
        setUser(response.user);
        setMemberships(response.memberships);
        setActiveCompanyId(companyId);
        setJustCompletedOnboarding(true);
        setStatus("authenticated");
    }, []);

    const finishSuccessTransition = useCallback(() => {
        setJustCompletedOnboarding(false);
    }, []);

    const refreshUser = useCallback(async () => {
        const me = await authApi.getMe();
        setUser(me);
        if (me.memberships && me.memberships.length > 0) {
            setMemberships(me.memberships);
        } else if (me.company) {
            setMemberships([me.company]);
        }
    }, []);

    const signOut = useCallback(async () => {
        try {
            const tokens = await tokenStorage.getTokens();
            if (tokens.refresh) {
                await authApi.logout(tokens.refresh);
            }
        } catch {
            // Proceed to clear local tokens even if server refresh already expired
        } finally {
            await tokenStorage.clearAll();
            queryClient.clear();
            setUser(null);
            setMemberships([]);
            setActiveCompanyId(null);
            setOnboardingToken(null);
            setOnboardingStatus(null);
            setJustCompletedOnboarding(false);
            setStatus("unauthenticated");
        }
    }, []);

    return (
        <AuthContext.Provider
            value={{
                status,
                bootstrapError,
                user,
                memberships,
                activeCompanyId,
                onboardingToken,
                onboardingStatus,
                justCompletedOnboarding,
                retryBootstrap,
                loginWithPassword,
                selectCompany,
                completeAuthenticatedSession,
                startOnboardingSession,
                refreshOnboardingStatus,
                completeOnboardingSession,
                finishSuccessTransition,
                refreshUser,
                signOut,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext);
    if (!ctx) {
        throw new Error("useAuth must be used inside AuthProvider.");
    }
    return ctx;
}
