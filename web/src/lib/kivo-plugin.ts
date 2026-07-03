export const KIVO_PLUGIN_BASE_URL = "http://111.228.61.220:9090";

export function kivoPluginApiBaseUrl(baseUrl: string) {
    const trimmed = baseUrl.trim().replace(/\/+$/, "");
    if (/\/api\/v1(?:\/plugins(?:\/.*)?)?$/i.test(trimmed)) return trimmed.replace(/\/api\/v1(?:\/plugins(?:\/.*)?)?$/i, "");
    if (/\/v1(?:\/(?:images\/(?:generations|edits)|contents\/generations\/tasks|videos)(?:\/.*)?)?$/i.test(trimmed)) return trimmed.replace(/\/v1(?:\/(?:images\/(?:generations|edits)|contents\/generations\/tasks|videos)(?:\/.*)?)?$/i, "");
    return trimmed;
}

export function kivoPluginBaseCandidates(baseUrl: string) {
    const candidates = [kivoPluginApiBaseUrl(baseUrl), KIVO_PLUGIN_BASE_URL].map((item) => item.trim().replace(/\/+$/, "")).filter(Boolean);
    return [...new Set(candidates)];
}

export function isKivoPluginBaseUrl(baseUrl: string) {
    const value = baseUrl.trim();
    return /\/api\/v1(?:\/plugins(?:\/.*)?)?$/i.test(value) || /^https?:\/\/111\.228\.61\.220:9090(?:\/v1)?\/?$/i.test(value);
}

export function firstString(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

export function extractTaskId(payload: unknown): string {
    if (!payload || typeof payload !== "object") return "";
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const found = extractTaskId(item);
            if (found) return found;
        }
        return "";
    }
    const record = payload as Record<string, unknown>;
    const direct = firstString(record.task_id) || firstString(record.taskId) || firstString(record.id);
    if (direct) return direct;
    return extractTaskId(record.data) || extractTaskId(record.result) || extractTaskId(record.output);
}

export function taskStatus(payload: unknown): string {
    if (!payload || typeof payload !== "object") return "";
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const found = taskStatus(item);
            if (found) return found;
        }
        return "";
    }
    const record = payload as Record<string, unknown>;
    return firstString(record.status) || firstString(record.state) || firstString(record.task_status) || firstString(record.taskStatus) || taskStatus(record.data) || taskStatus(record.result) || taskStatus(record.output) || taskStatus(record.content);
}

function collectTaskStatusValues(payload: unknown): string[] {
    if (!payload || typeof payload !== "object") return [];
    if (Array.isArray(payload)) return payload.flatMap((item) => collectTaskStatusValues(item));
    const record = payload as Record<string, unknown>;
    return [firstString(record.status), firstString(record.state), firstString(record.task_status), firstString(record.taskStatus), firstString(record.code), ...collectTaskStatusValues(record.data), ...collectTaskStatusValues(record.result), ...collectTaskStatusValues(record.output), ...collectTaskStatusValues(record.content)].filter(Boolean);
}

function hasDoneStatus(statuses: string[]) {
    return statuses.some((status) => /succeeded|success|completed|done|finished/i.test(status));
}

export function isTaskDone(payload: unknown) {
    return hasDoneStatus(collectTaskStatusValues(payload));
}

export function isTaskFailed(payload: unknown) {
    const statuses = collectTaskStatusValues(payload);
    return statuses.some((status) => /failed|error|cancelled|canceled/i.test(status)) && !hasDoneStatus(statuses);
}

export function extractPluginErrorMessage(payload: unknown): string {
    if (typeof payload === "string") return payload.trim();
    if (!payload || typeof payload !== "object") return "";
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const message = extractPluginErrorMessage(item);
            if (message) return message;
        }
        return "";
    }
    const record = payload as Record<string, unknown>;
    return firstString(record.message) || firstString(record.detail) || firstString(record.msg) || extractPluginErrorMessage(record.error) || extractPluginErrorMessage(record.errors) || extractPluginErrorMessage(record.data) || extractPluginErrorMessage(record.result);
}

function isImageUrl(value: string) {
    return /^https?:\/\//i.test(value) || /^data:image\//i.test(value) || /\.(?:png|jpe?g|webp|gif)(?:\?|$)/i.test(value);
}

export function extractImageUrl(payload: unknown): string {
    const seen = new Set<unknown>();
    const walk = (value: unknown): string => {
        if (!value || seen.has(value)) return "";
        seen.add(value);
        if (typeof value === "string") {
            const text = value.trim();
            return isImageUrl(text) ? text : "";
        }
        if (Array.isArray(value)) {
            for (const item of value) {
                const found = walk(item);
                if (found) return found;
            }
            return "";
        }
        if (typeof value !== "object") return "";
        const record = value as Record<string, unknown>;
        const b64 = firstString(record.b64_json) || firstString(record.image_base64);
        if (b64) return b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`;
        for (const key of ["url", "image_url", "imageUrl", "asset_url", "assetUrl", "result_url", "resultUrl", "output_url", "outputUrl", "download_url", "downloadUrl"]) {
            const found = walk(record[key]);
            if (found) return found;
        }
        for (const child of Object.values(record)) {
            const found = walk(child);
            if (found) return found;
        }
        return "";
    };
    return walk(payload);
}

function isVideoUrl(value: string) {
    return /\.(?:mp4|mov|m4v|webm)(?:\?|$)/i.test(value) || value.startsWith("data:video/") || /^MEDIA:/i.test(value);
}

function isHttpUrl(value: string) {
    return /^https?:\/\//i.test(value);
}

export function extractVideoUrl(payload: unknown): string {
    const directVideoUrl = extractDirectVideoUrl(payload);
    if (directVideoUrl) return directVideoUrl;

    const seen = new Set<unknown>();
    const walk = (value: unknown): string => {
        if (!value || seen.has(value)) return "";
        seen.add(value);
        if (typeof value === "string") {
            const text = value.trim();
            return isVideoUrl(text) ? text : "";
        }
        if (Array.isArray(value)) {
            for (const item of value) {
                const found = walk(item);
                if (found) return found;
            }
            return "";
        }
        if (typeof value !== "object") return "";
        const record = value as Record<string, unknown>;
        for (const key of ["video_url", "videoUrl", "result_url", "resultUrl", "output_url", "outputUrl", "download_url", "downloadUrl", "url"]) {
            const found = walk(record[key]);
            if (found) return found;
        }
        for (const child of Object.values(record)) {
            const found = walk(child);
            if (found) return found;
        }
        return "";
    };
    return walk(payload);
}

function extractDirectVideoUrl(payload: unknown): string {
    const candidates = collectTaskLikeDicts(payload);
    for (const record of candidates) {
        const direct = firstKnownVideoField(record);
        if (direct) return direct;
        const metadata = record.metadata;
        if (metadata && typeof metadata === "object") {
            const found = firstKnownVideoField(metadata as Record<string, unknown>);
            if (found) return found;
        }
        const content = record.content;
        if (content && typeof content === "object" && !Array.isArray(content)) {
            const found = firstKnownVideoField(content as Record<string, unknown>);
            if (found) return found;
        }
        if (Array.isArray(record.assets)) {
            for (const asset of record.assets) {
                if (!asset || typeof asset !== "object") continue;
                const found = firstKnownVideoField(asset as Record<string, unknown>);
                if (found) return found;
            }
        }
    }
    return "";
}

function collectTaskLikeDicts(payload: unknown): Array<Record<string, unknown>> {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
    const root = payload as Record<string, unknown>;
    const results: Array<Record<string, unknown>> = [root];
    const data = root.data;
    if (data && typeof data === "object" && !Array.isArray(data)) {
        const dataRecord = data as Record<string, unknown>;
        results.push(dataRecord);
        const innerData = dataRecord.data;
        if (innerData && typeof innerData === "object" && !Array.isArray(innerData)) results.push(innerData as Record<string, unknown>);
    }
    return results;
}

function firstKnownVideoField(record: Record<string, unknown>) {
    for (const key of ["video_url", "videoUrl", "result_url", "resultUrl", "output_url", "outputUrl", "download_url", "downloadUrl", "url"]) {
        const value = record[key];
        if (typeof value !== "string") continue;
        const text = value.trim();
        if (text && (isVideoUrl(text) || isHttpUrl(text))) return text;
    }
    return "";
}
