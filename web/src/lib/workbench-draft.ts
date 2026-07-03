"use client";

import { nanoid } from "nanoid";

import { resolveImageUrl } from "@/services/image-storage";
import type { HomeCreationMode } from "@/constant/home-showcase";
import type { ReferenceImage } from "@/types/image";

export const WORKBENCH_DRAFT_STORAGE_KEY = "kivo:workbench-draft";

export type WorkbenchDraftReference = {
    id?: string;
    name?: string;
    type?: string;
    dataUrl?: string;
    url?: string;
    storageKey?: string;
};

export type WorkbenchDraft = {
    id: string;
    kind: HomeCreationMode;
    prompt: string;
    model?: string;
    size: string;
    resolution: string;
    duration?: string;
    references: WorkbenchDraftReference[];
    autoRun: boolean;
    source: "home" | "case";
    createdAt: number;
};

export function saveWorkbenchDraft(draft: Omit<WorkbenchDraft, "id" | "createdAt">) {
    const nextDraft: WorkbenchDraft = { ...draft, id: nanoid(), createdAt: Date.now() };
    sessionStorage.setItem(WORKBENCH_DRAFT_STORAGE_KEY, JSON.stringify(nextDraft));
    return nextDraft;
}

export function takeWorkbenchDraft(kind: HomeCreationMode) {
    const raw = sessionStorage.getItem(WORKBENCH_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    try {
        const draft = JSON.parse(raw) as WorkbenchDraft;
        if (draft.kind !== kind) return null;
        sessionStorage.removeItem(WORKBENCH_DRAFT_STORAGE_KEY);
        return draft;
    } catch {
        sessionStorage.removeItem(WORKBENCH_DRAFT_STORAGE_KEY);
        return null;
    }
}

export async function draftReferencesToImages(references: WorkbenchDraftReference[]): Promise<ReferenceImage[]> {
    return Promise.all(
        references
            .filter((item) => item.storageKey || item.dataUrl || item.url)
            .map(async (item, index) => {
                const fallback = item.dataUrl || item.url || "";
                const dataUrl = item.storageKey ? await resolveImageUrl(item.storageKey, fallback) : fallback;
                return {
                    id: item.id || nanoid(),
                    name: item.name || `参考图 ${index + 1}`,
                    type: item.type || inferImageType(dataUrl),
                    dataUrl,
                    url: item.url,
                    storageKey: item.storageKey,
                };
            }),
    );
}

export function imageResolutionToQuality(value: string) {
    const normalized = value.trim().toLowerCase();
    if (normalized === "4k" || normalized === "high") return "high";
    if (normalized === "2k" || normalized === "medium" || normalized === "hd") return "medium";
    if (normalized === "1k" || normalized === "low" || normalized === "standard") return "low";
    return "medium";
}

export function videoResolutionToQuality(value: string) {
    return value.trim().replace(/p$/i, "") || "720";
}

export function durationToSeconds(value: string | undefined) {
    return String(Math.max(1, Math.min(20, Math.floor(Number(String(value || "5").replace(/s$/i, "")) || 5))));
}

function inferImageType(value: string) {
    const match = value.match(/^data:([^;]+);/);
    if (match?.[1]) return match[1];
    if (/\.webp($|\?)/i.test(value)) return "image/webp";
    if (/\.png($|\?)/i.test(value)) return "image/png";
    return "image/jpeg";
}
