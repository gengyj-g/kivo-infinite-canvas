"use client";

import { useCallback, useEffect, useState } from "react";

import { KIVO_PLUGIN_BASE_URL } from "@/lib/kivo-plugin";
import { createModelChannel, filterModelsByCapability, modelOptionName, modelOptionsFromChannels, normalizeModelOptionValue, useConfigStore, type AiConfig, type ModelChannel } from "@/stores/use-config-store";

const AUTH_STORAGE_KEY = "infinite-canvas:kivo-user";
const LEGACY_AUTH_STORAGE_KEY = "infinite-canvas:fake-user";
const AUTH_CHANGE_EVENT = "infinite-canvas:kivo-auth-change";
const AUTH_CHANNEL_PREFIX = "kivo-auth";
const KIVO_PLUGIN_MODELS = ["image-generate", "image-edit", "video-generate"];

type BackendUser = {
    id?: string | number;
    username?: string;
    mobile?: string;
    email?: string;
    points?: number | string | null;
    credits?: number | string | null;
    [key: string]: unknown;
};

type AuthCredential = {
    apiKey: string;
    baseUrl: string;
    providers: Array<{
        provider: string;
        apiKey: string;
        baseUrl: string;
        models: string[];
    }>;
};

type BackendAuthResponse = {
    authenticated: boolean;
    session: {
        phoneNumber?: string;
        user?: BackendUser | null;
        loggedInAt: number;
    } | null;
    credential: AuthCredential | null;
};

export type FakeUser = {
    phone: string;
    nickname: string;
    credits: number;
    user?: BackendUser | null;
    loggedInAt: number;
};

export type KivoLoginPayload = {
    username: string;
    password: string;
};

export type KivoRegisterPayload = {
    username: string;
    account: string;
    password: string;
    code: string;
};

function readStoredUser(): FakeUser | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        if (!raw) {
            window.localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY);
            return null;
        }
        return JSON.parse(raw) as FakeUser;
    } catch {
        return null;
    }
}

function emitAuthChange() {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function userFromResponse(response: BackendAuthResponse): FakeUser {
    const session = response.session;
    const profile = session?.user ?? null;
    const phone = String(profile?.mobile || session?.phoneNumber || "");
    const nickname = String(profile?.username || profile?.email || phone.slice(-4) || "用户");
    const rawCredits = profile?.points ?? profile?.credits ?? 0;
    const credits = Math.max(0, Math.floor(Number(rawCredits) || 0));
    return {
        phone,
        nickname,
        credits,
        user: profile,
        loggedInAt: session?.loggedInAt || Date.now(),
    };
}

function storeUser(user: FakeUser) {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    window.localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY);
    emitAuthChange();
}

async function postAuth<T>(action: "login" | "register" | "send-code" | "session", body: Record<string, unknown>): Promise<T> {
    const response = await fetch(`/api/auth/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { message?: string } | T | null;
    const errorMessage = payload && typeof payload === "object" && "message" in payload ? payload.message : "";
    if (!response.ok) throw new Error(errorMessage || "认证请求失败");
    return payload as T;
}

function normalizeBaseUrl(baseUrl: string) {
    const value = baseUrl.trim().replace(/\/+$/, "");
    if (/\/api\/v1(?:\/plugins(?:\/.*)?)?$/i.test(value)) return value;
    return /\/v1$/i.test(value) ? value : `${value}/v1`;
}

function channelIdForProvider(provider: string, index: number) {
    const suffix = provider
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return `${AUTH_CHANNEL_PREFIX}-${suffix || index + 1}`;
}

function uniqueModels(models: string[]) {
    return Array.from(new Set(models.map((model) => model.trim()).filter(Boolean)));
}

function normalizeDefaultModel(value: string, options: string[]) {
    if (options.includes(value)) return value;
    return options[0] || value;
}

function keepOrSuggest(current: string[], suggested: string[], allModels: string[]) {
    const available = new Set(allModels);
    const kept = uniqueModels(current).filter((model) => available.has(model));
    return kept.length ? kept : suggested;
}

function withChannels(config: AiConfig, channels: ModelChannel[]): AiConfig {
    const models = modelOptionsFromChannels(channels);
    const imageModels = keepOrSuggest(config.imageModels, filterModelsByCapability(models, "image"), models);
    const videoModels = keepOrSuggest(config.videoModels, filterModelsByCapability(models, "video"), models);
    const textModels = keepOrSuggest(config.textModels, filterModelsByCapability(models, "text"), models);
    const audioModels = keepOrSuggest(config.audioModels, filterModelsByCapability(models, "audio"), models);
    return {
        ...config,
        channels,
        models,
        baseUrl: channels[0]?.baseUrl || config.baseUrl,
        apiKey: channels[0]?.apiKey || config.apiKey,
        apiFormat: channels[0]?.apiFormat || config.apiFormat,
        imageModels,
        videoModels,
        textModels,
        audioModels,
        imageModel: normalizeDefaultModel(config.imageModel, imageModels),
        videoModel: normalizeDefaultModel(config.videoModel, videoModels),
        textModel: normalizeDefaultModel(config.textModel, textModels),
        audioModel: normalizeDefaultModel(config.audioModel, audioModels),
    };
}

function applyCredentialToConfig(credential: AuthCredential | null) {
    if (!credential?.apiKey || !credential.baseUrl) return;
    const store = useConfigStore.getState();
    const config = store.config;
    const manualChannels = config.channels.filter((channel) => !channel.id.startsWith(AUTH_CHANNEL_PREFIX));
    const providers = credential.providers.length
        ? credential.providers
        : [
              {
                  provider: "sub2api",
                  apiKey: credential.apiKey,
                  baseUrl: credential.baseUrl,
                  models: config.models.map(modelOptionName),
              },
          ];
    const hasPluginProvider = providers.some((entry) => /111\.228\.61\.220:9090|\/api\/v1\/plugins/i.test(entry.baseUrl));
    if (!hasPluginProvider) {
        providers.push({
            provider: "kivo-plugin",
            apiKey: credential.apiKey,
            baseUrl: KIVO_PLUGIN_BASE_URL,
            models: KIVO_PLUGIN_MODELS,
        });
    }
    const authChannels = providers.map((entry, index) => {
        const isPluginProvider = /111\.228\.61\.220:9090|\/api\/v1\/plugins/i.test(entry.baseUrl) || /kivo-plugin|shadow/i.test(entry.provider);
        return createModelChannel({
            id: channelIdForProvider(entry.provider, index),
            name: entry.provider === "sub2api" ? "KIVO sub2api" : `KIVO ${entry.provider}`,
            baseUrl: normalizeBaseUrl(entry.baseUrl),
            apiKey: entry.apiKey,
            apiFormat: "openai",
            models: uniqueModels(isPluginProvider ? [...entry.models, ...KIVO_PLUGIN_MODELS] : entry.models.length ? entry.models : config.models.map(modelOptionName)),
        });
    });
    const nextConfig = withChannels(config, [...authChannels, ...manualChannels]);
    const preferredImageModel = nextConfig.models.find((model) => modelOptionName(model) === "image-generate");
    const preferredVideoModel = nextConfig.models.find((model) => modelOptionName(model) === "video-generate");
    if (preferredImageModel) {
        nextConfig.model = preferredImageModel;
        nextConfig.imageModel = preferredImageModel;
    }
    if (preferredVideoModel) nextConfig.videoModel = preferredVideoModel;
    (Object.keys(nextConfig) as Array<keyof AiConfig>).forEach((key) => store.updateConfig(key, nextConfig[key]));
}

function clearAuthCredentialConfig() {
    const store = useConfigStore.getState();
    const config = store.config;
    const channels = config.channels.filter((channel) => !channel.id.startsWith(AUTH_CHANNEL_PREFIX));
    if (channels.length === config.channels.length) return;
    const fallbackChannels = channels.length ? channels : [createModelChannel({ id: "default", name: "默认渠道" })];
    const nextConfig = withChannels(config, fallbackChannels);
    (Object.keys(nextConfig) as Array<keyof AiConfig>).forEach((key) => store.updateConfig(key, nextConfig[key]));
}

function storeAuthenticatedResponse(response: BackendAuthResponse) {
    if (!response.authenticated || !response.session) throw new Error("登录失败，请重试");
    const user = userFromResponse(response);
    storeUser(user);
    applyCredentialToConfig(response.credential);
    return user;
}

export async function loginFakeUser(username: string, password = "") {
    const response = await postAuth<BackendAuthResponse>("login", { username, password });
    return storeAuthenticatedResponse(response);
}

export async function registerKivoUser(payload: KivoRegisterPayload) {
    const response = await postAuth<BackendAuthResponse>("register", payload);
    return storeAuthenticatedResponse(response);
}

export async function sendKivoAuthCode(account: string) {
    const response = await postAuth<{ message: string }>("send-code", { account });
    return response.message || "验证码已发送";
}

export async function refreshKivoUserCredits() {
    const current = readStoredUser();
    if (!current) return null;
    const response = await fetch("/api/credits/balance", { cache: "no-store" });
    const payload = (await response.json().catch(() => null)) as { user?: BackendUser; credits?: number; message?: string } | null;
    if (!response.ok) throw new Error(payload?.message || "刷新积分失败");
    const nextUser: FakeUser = {
        ...current,
        credits: Math.max(0, Math.floor(Number(payload?.credits) || 0)),
        user: payload?.user || current.user,
    };
    storeUser(nextUser);
    return nextUser;
}

export async function syncKivoCredential() {
    const response = await postAuth<BackendAuthResponse>("session", {});
    if (response.authenticated) applyCredentialToConfig(response.credential);
    return response.authenticated;
}

export async function logoutFakeUser() {
    fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY);
    clearAuthCredentialConfig();
    emitAuthChange();
}

export function useFakeAuth() {
    const [hydrated, setHydrated] = useState(false);
    const [user, setUser] = useState<FakeUser | null>(null);

    const refresh = useCallback(() => {
        setUser(readStoredUser());
    }, []);

    useEffect(() => {
        setHydrated(true);
        refresh();
        if (readStoredUser()) void syncKivoCredential().catch(() => undefined);
        void refreshKivoUserCredits().catch(() => undefined);
        window.addEventListener("storage", refresh);
        window.addEventListener(AUTH_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener("storage", refresh);
            window.removeEventListener(AUTH_CHANGE_EVENT, refresh);
        };
    }, [refresh]);

    return {
        hydrated,
        user,
        login: loginFakeUser,
        register: registerKivoUser,
        sendCode: sendKivoAuthCode,
        refreshUser: refreshKivoUserCredits,
        logout: logoutFakeUser,
    };
}
