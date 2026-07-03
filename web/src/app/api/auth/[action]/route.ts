import { NextRequest, NextResponse } from "next/server";

export const DEFAULT_BACKEND_API_BASE_URL = process.env.KIVO_BACKEND_API_BASE_URL || "http://111.228.61.220:8090/api/v1";
export const DEFAULT_SUB2API_BASE_URL = process.env.KIVO_SUB2API_BASE_URL || "http://111.228.61.220:8090";

type AuthAction = "login" | "register" | "send-code" | "logout" | "session";

type AuthUserProfile = {
    id?: string | number;
    username?: string;
    mobile?: string;
    email?: string;
    points?: number | string | null;
    credits?: number | string | null;
    [key: string]: unknown;
};

type AuthSession = {
    baseUrl: string;
    accessToken: string;
    tokenType: string;
    phoneNumber?: string;
    user?: AuthUserProfile | null;
    globalApiKey?: Record<string, unknown> | null;
    loggedInAt: number;
};

type BootstrapProviderSyncEntry = {
    provider: string;
    apiKey: string;
    baseUrl: string;
    models: string[];
};

type AuthResponse = {
    authenticated: boolean;
    session: {
        phoneNumber?: string;
        user?: AuthUserProfile | null;
        loggedInAt: number;
    } | null;
    credential: {
        apiKey: string;
        baseUrl: string;
        providers: BootstrapProviderSyncEntry[];
    } | null;
};

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
    const { action } = await context.params;
    if (!isAuthAction(action)) return jsonError("Unsupported auth action", 404);

    try {
        const body = await request.json().catch(() => ({}));
        if (action === "logout") {
            const response = NextResponse.json({ authenticated: false });
            clearAuthCookies(response);
            return response;
        }
        if (action === "session") {
            const session = readAuthSessionFromCookies(request);
            if (!session) return NextResponse.json<AuthResponse>({ authenticated: false, session: null, credential: null });
            const authResponse = await buildAuthResponse(session);
            const response = NextResponse.json<AuthResponse>(authResponse);
            setAuthCookies(response, session, authResponse.credential);
            return response;
        }
        if (action === "send-code") {
            const message = await sendBackendVerifyCode(String(body.account || ""));
            return NextResponse.json({ message });
        }
        if (action === "register") {
            const session = await registerBackendUser({
                username: String(body.username || ""),
                account: String(body.account || ""),
                password: String(body.password || ""),
                code: String(body.code || ""),
            });
            const authResponse = await buildAuthResponse(session);
            const response = NextResponse.json<AuthResponse>(authResponse);
            setAuthCookies(response, session, authResponse.credential);
            return response;
        }
        const session = await loginBackendUser({
            username: String(body.username || ""),
            password: String(body.password || ""),
        });
        const authResponse = await buildAuthResponse(session);
        const response = NextResponse.json<AuthResponse>(authResponse);
        setAuthCookies(response, session, authResponse.credential);
        return response;
    } catch (error) {
        return jsonError(error instanceof Error ? error.message : "认证失败", 400);
    }
}

function isAuthAction(value: string): value is AuthAction {
    return value === "login" || value === "register" || value === "send-code" || value === "logout" || value === "session";
}

function normalizeCashierBaseUrl(input?: string): string {
    const raw = (input || DEFAULT_SUB2API_BASE_URL).trim().replace(/\/+$/, "");
    if (!raw) return DEFAULT_SUB2API_BASE_URL;
    if (/\/api\/v1$/i.test(raw)) return raw.replace(/\/api\/v1$/i, "");
    if (/\/v1$/i.test(raw)) return raw.replace(/\/v1$/i, "");
    return raw;
}

function setAuthCookies(response: NextResponse, session: AuthSession, credential: AuthResponse["credential"]) {
    const maxAge = 60 * 60 * 24 * 30;
    const common = { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge };
    response.cookies.set("kivo_backend_base_url", session.baseUrl, common);
    response.cookies.set("kivo_access_token", session.accessToken, common);
    response.cookies.set("kivo_cashier_base_url", normalizeCashierBaseUrl(credential?.baseUrl || DEFAULT_SUB2API_BASE_URL), common);
    if (credential?.apiKey) response.cookies.set("kivo_api_key", credential.apiKey, common);
}

function clearAuthCookies(response: NextResponse) {
    for (const key of ["kivo_backend_base_url", "kivo_access_token", "kivo_cashier_base_url", "kivo_api_key"]) {
        response.cookies.set(key, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
    }
}

function readAuthSessionFromCookies(request: NextRequest): AuthSession | null {
    const accessToken = request.cookies.get("kivo_access_token")?.value?.trim();
    if (!accessToken) return null;
    const baseUrl = request.cookies.get("kivo_backend_base_url")?.value?.trim() || DEFAULT_BACKEND_API_BASE_URL;
    const cashierBaseUrl = request.cookies.get("kivo_cashier_base_url")?.value?.trim() || DEFAULT_SUB2API_BASE_URL;
    const apiKey = request.cookies.get("kivo_api_key")?.value?.trim();
    return {
        baseUrl,
        accessToken,
        tokenType: "bearer",
        globalApiKey: apiKey ? { api_key: apiKey, base_url: cashierBaseUrl } : null,
        loggedInAt: Date.now(),
    };
}

function jsonError(message: string, status: number) {
    return NextResponse.json({ message }, { status });
}

function buildCommonHeaders(extra?: Record<string, string | number | undefined>): Record<string, string> {
    const headers: Record<string, string> = { Accept: "application/json" };
    for (const [key, value] of Object.entries(extra || {})) {
        if (value === undefined || value === "") continue;
        headers[key] = String(value);
    }
    return headers;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
    try {
        return (await response.json()) as T;
    } catch {
        return null;
    }
}

function unwrapBackendEnvelope<T>(payload: unknown): T {
    if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        if ("code" in record) {
            const code = String(record.code ?? "");
            if (code !== "0" && code !== "10") {
                const rawMessage = record.message;
                if (rawMessage && typeof rawMessage === "object") {
                    const nested = rawMessage as Record<string, unknown>;
                    const nestedText = nested.msg || nested.message;
                    if (typeof nestedText === "string" && nestedText.trim()) throw new Error(nestedText.trim());
                }
                if (typeof rawMessage === "string" && rawMessage.trim()) throw new Error(rawMessage.trim());
                throw new Error("Backend request failed");
            }
            return (record.data ?? null) as T;
        }
    }
    return payload as T;
}

function extractErrorMessage(payload: unknown, response: Response): string {
    if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        const detail = record.detail;
        if (typeof detail === "string" && detail.trim()) return detail.trim();
        const message = record.message;
        if (typeof message === "string" && message.trim()) return message.trim();
        if (message && typeof message === "object") {
            const nested = message as Record<string, unknown>;
            const nestedText = nested.msg || nested.message;
            if (typeof nestedText === "string" && nestedText.trim()) return nestedText.trim();
        }
        const error = record.error;
        if (typeof error === "string" && error.trim()) return error.trim();
    }
    return `${response.status} ${response.statusText}`.trim();
}

async function requestBackend<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${DEFAULT_BACKEND_API_BASE_URL}${path}`, {
        ...init,
        cache: "no-store",
    });
    const payload = await parseJsonSafe<T | Record<string, unknown>>(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, response));
    return unwrapBackendEnvelope<T>(payload);
}

function firstStringValue(value: unknown, keys: string[]): string {
    if (!value || typeof value !== "object") return "";
    const record = value as Record<string, unknown>;
    for (const key of keys) {
        const found = record[key];
        if (typeof found === "string" && found.trim()) return found.trim();
        if (typeof found === "number" && Number.isFinite(found)) return String(found);
    }
    return "";
}

function extractModelId(value: unknown): string {
    if (typeof value === "string") return value.trim();
    if (!value || typeof value !== "object") return "";
    return firstStringValue(value, ["id", "model", "name"]);
}

function normalizeOpenAiBaseUrl(input?: string): string {
    const raw = (input || DEFAULT_SUB2API_BASE_URL).trim().replace(/\/+$/, "");
    if (!raw) return `${DEFAULT_SUB2API_BASE_URL}/v1`;
    if (/\/v1$/i.test(raw)) return raw;
    return `${raw}/v1`;
}

function normalizeRawBaseUrl(input?: string): string {
    return (input || DEFAULT_SUB2API_BASE_URL).trim().replace(/\/+$/, "");
}

function extractSub2ApiCredential(value: unknown): { apiKey: string; baseUrl: string } | null {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const apiKey = firstStringValue(record, ["api_key", "apiKey", "key", "token", "auth_token", "authToken", "value"]);
    if (!apiKey) return null;
    const rawBaseUrl = firstStringValue(record, ["base_url", "baseUrl", "api_base", "apiBase", "url", "endpoint"]);
    return { apiKey, baseUrl: normalizeOpenAiBaseUrl(rawBaseUrl || DEFAULT_SUB2API_BASE_URL) };
}

function extractBootstrapProviders(payload: unknown): BootstrapProviderSyncEntry[] {
    const unwrapped = unwrapBackendEnvelope<unknown>(payload);
    if (!unwrapped || typeof unwrapped !== "object") return [];
    const root = unwrapped as Record<string, unknown>;
    const providerInfo = root.provider && typeof root.provider === "object" ? (root.provider as Record<string, unknown>) : null;
    const authInfo = root.auth && typeof root.auth === "object" ? (root.auth as Record<string, unknown>) : null;
    const modelInfo = root.model && typeof root.model === "object" ? (root.model as Record<string, unknown>) : null;
    const bootstrapProviderId = firstStringValue(providerInfo, ["id", "name", "provider"]) || "shadowgo-credit";
    const bootstrapBaseUrl = firstStringValue(providerInfo, ["base_url", "baseUrl", "url", "endpoint"]);
    const bootstrapApiKey = firstStringValue(authInfo, ["global_key", "globalKey", "api_key", "apiKey", "key", "token"]);
    const bootstrapModels = Array.isArray(modelInfo?.available) ? modelInfo.available.map(extractModelId).filter(Boolean) : [];
    if (bootstrapApiKey && bootstrapBaseUrl && bootstrapModels.length > 0) {
        return [{ provider: bootstrapProviderId, apiKey: bootstrapApiKey, baseUrl: normalizeRawBaseUrl(bootstrapBaseUrl), models: Array.from(new Set(bootstrapModels)) }];
    }

    const models = root.models && typeof root.models === "object" ? (root.models as Record<string, unknown>) : null;
    const providers = models?.providers && typeof models.providers === "object" ? (models.providers as Record<string, unknown>) : null;
    if (!providers) return [];
    const entries: BootstrapProviderSyncEntry[] = [];
    for (const [provider, rawConfig] of Object.entries(providers)) {
        if (!rawConfig || typeof rawConfig !== "object") continue;
        const config = rawConfig as Record<string, unknown>;
        const apiKey = firstStringValue(config, ["apiKey", "api_key", "key", "token", "authToken", "auth_token"]);
        const baseUrl = firstStringValue(config, ["baseUrl", "base_url", "url", "endpoint", "apiBase", "api_base"]);
        const modelIds = Array.isArray(config.models) ? config.models.map(extractModelId).filter(Boolean) : [];
        if (!apiKey || !baseUrl || modelIds.length === 0) continue;
        entries.push({ provider, apiKey, baseUrl: normalizeRawBaseUrl(baseUrl), models: Array.from(new Set(modelIds)) });
    }
    return entries;
}

async function fetchOpenClawBootstrap(session: AuthSession): Promise<BootstrapProviderSyncEntry[]> {
    const response = await fetch(`${session.baseUrl}/users/openclaw/bootstrap`, {
        method: "GET",
        headers: buildCommonHeaders({ Authorization: `Bearer ${session.accessToken}` }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
    });
    const payload = await parseJsonSafe<unknown>(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, response));
    return extractBootstrapProviders(payload);
}

async function loginBackendUser(params: { username: string; password: string }): Promise<AuthSession> {
    const username = params.username.trim();
    const password = params.password;
    if (!username) throw new Error("请输入账号");
    if (!password) throw new Error("请输入密码");

    const form = new URLSearchParams();
    const deviceId = `web-${crypto.randomUUID()}`;
    form.set("grant_type", "password");
    form.set("username", username);
    form.set("password", password);
    form.set("scope", "");
    form.set("device_id", deviceId);
    form.set("terminal_id", deviceId);

    const loginPayload = await requestBackend<Record<string, unknown>>("/users/login", {
        method: "POST",
        headers: buildCommonHeaders({
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Kivo-Device-Id": deviceId,
        }),
        body: form.toString(),
    });
    const accessToken = String(loginPayload.access_token || loginPayload.UserLoginToken || "").trim();
    if (!accessToken) throw new Error("登录成功，但未返回访问令牌");

    const user = await requestBackend<AuthUserProfile>("/users/me", {
        method: "GET",
        headers: buildCommonHeaders({ Authorization: `Bearer ${accessToken}` }),
    }).catch(() => null);

    return {
        baseUrl: DEFAULT_BACKEND_API_BASE_URL,
        accessToken,
        tokenType: String(loginPayload.token_type || "bearer"),
        phoneNumber: String(loginPayload.PhoneNumber || username || ""),
        user,
        globalApiKey: loginPayload.global_api_key && typeof loginPayload.global_api_key === "object" ? (loginPayload.global_api_key as Record<string, unknown>) : null,
        loggedInAt: Date.now(),
    };
}

async function sendBackendVerifyCode(account: string): Promise<string> {
    const normalized = account.trim();
    if (!normalized) throw new Error("请输入手机号");
    const verifyUrl = new URL(`${DEFAULT_BACKEND_API_BASE_URL}/users/getverifycode`);
    verifyUrl.searchParams.set("PhoneNumber", normalized);
    verifyUrl.searchParams.set("code_type", "1");
    verifyUrl.searchParams.set("source", "DESKTOP");
    const response = await fetch(verifyUrl.toString(), {
        method: "GET",
        headers: buildCommonHeaders(),
        cache: "no-store",
    });
    const payload = await parseJsonSafe<Record<string, unknown>>(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, response));
    const data = unwrapBackendEnvelope<string>(payload);
    return typeof data === "string" ? data : "验证码已发送";
}

async function registerBackendUser(params: { username: string; account: string; password: string; code: string }): Promise<AuthSession> {
    const username = params.username.trim();
    const account = params.account.trim();
    const password = params.password;
    const code = params.code.trim();
    if (!username) throw new Error("请输入用户名");
    if (!account) throw new Error("请输入手机号");
    if (!password) throw new Error("请输入密码");
    if (!code) throw new Error("请输入验证码");

    const form = new URLSearchParams();
    const deviceId = `web-${crypto.randomUUID()}`;
    form.set("username", username);
    form.set("account", account);
    form.set("password_new_1", password);
    form.set("password_new_2", password);
    form.set("code", code);
    form.set("device_id", deviceId);
    form.set("terminal_id", deviceId);

    const registerData = await requestBackend<Record<string, unknown>>("/users/register", {
        method: "POST",
        headers: buildCommonHeaders({
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Kivo-Device-Id": deviceId,
        }),
        body: form.toString(),
    });

    const session = await loginBackendUser({ username: account, password });
    if (!session.globalApiKey && registerData?.global_api_key && typeof registerData.global_api_key === "object") {
        return { ...session, globalApiKey: registerData.global_api_key as Record<string, unknown> };
    }
    return session;
}

async function buildAuthResponse(session: AuthSession): Promise<AuthResponse> {
    const providers = await fetchOpenClawBootstrap(session).catch(() => []);
    const fallbackCredential = providers.length ? null : extractSub2ApiCredential(session.globalApiKey);
    const firstProvider = providers[0];
    const credential = firstProvider
        ? {
              apiKey: firstProvider.apiKey,
              baseUrl: normalizeOpenAiBaseUrl(firstProvider.baseUrl),
              providers,
          }
        : fallbackCredential
          ? { ...fallbackCredential, providers: [] }
          : null;
    return {
        authenticated: true,
        session: {
            phoneNumber: session.phoneNumber,
            user: session.user,
            loggedInAt: session.loggedInAt,
        },
        credential,
    };
}
