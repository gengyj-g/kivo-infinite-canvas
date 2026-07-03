"use client";

import { homeShowcase, type HomeCreationMode, type HomeShowcaseCase, type HomeShowcaseGroup } from "@/constant/home-showcase";

export const TEMPLATE_STORAGE_KEY = "kivo:home-templates:v2";

export type TemplateShowcase = Record<HomeCreationMode, HomeShowcaseGroup>;

export function defaultPromptForTemplate(item: HomeShowcaseCase) {
    const type = item.type || item.category || "最新";
    if (item.kind === "video") {
        return `【时长】：${item.duration || "15s"}
【视频风格类型】：${type}短视频，画面明亮，节奏紧凑，镜头自然切换。
【开场】：用醒目的产品或人物动作吸引注意，快速建立场景。
【视频内容】：围绕“${item.title}”展开，展示关键细节、动作变化和结果反馈。
【视频节奏与氛围】：剪辑与音乐节拍贴合，整体有现代感和品牌质感。
【对话】：用自然口语解释亮点，让观众快速理解价值。`;
    }
    return `【画面主题】：${item.title}
【图片类型】：${type}，适合电商、社媒或品牌展示。
【画面内容】：突出主体和核心卖点，加入自然光影、清晰材质和细节层次。
【构图】：主体明确，背景干净，有高级商业视觉质感。
【风格】：真实摄影，细节丰富，色彩协调。`;
}

export function normalizeTemplate(item: HomeShowcaseCase): HomeShowcaseCase {
    const type = item.type || item.category || "最新";
    const mediaUrl = item.mediaUrl || item.previewUrl || item.thumbnailUrl;
    return {
        ...item,
        type,
        category: type,
        prompt: item.prompt || defaultPromptForTemplate({ ...item, type }),
        mediaUrl,
        thumbnailUrl: item.thumbnailUrl || mediaUrl,
        size: item.size || "16:9",
        resolution: item.resolution || (item.kind === "video" ? "720p" : "2K"),
        duration: item.kind === "video" ? item.duration || "15s" : undefined,
        referenceUrls: item.referenceUrls || [],
    };
}

export function normalizeShowcase(showcase: TemplateShowcase): TemplateShowcase {
    return {
        video: {
            ...showcase.video,
            filters: buildTemplateFilters(showcase.video.cases),
            cases: showcase.video.cases.map(normalizeTemplate),
        },
        image: {
            ...showcase.image,
            filters: buildTemplateFilters(showcase.image.cases),
            cases: showcase.image.cases.map(normalizeTemplate),
        },
    };
}

export function buildTemplateFilters(items: HomeShowcaseCase[]) {
    const types = items.map((item) => item.type || item.category).filter((type): type is string => Boolean(type));
    return ["最新", ...Array.from(new Set(types))];
}

export function readTemplateShowcase(): TemplateShowcase {
    if (typeof window === "undefined") return normalizeShowcase(homeShowcase);
    try {
        const raw = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
        if (!raw) return normalizeShowcase(homeShowcase);
        return normalizeShowcase(JSON.parse(raw) as TemplateShowcase);
    } catch {
        return normalizeShowcase(homeShowcase);
    }
}

export function saveTemplateShowcase(showcase: TemplateShowcase) {
    const normalized = normalizeShowcase(showcase);
    window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new Event("kivo:templates-change"));
    return normalized;
}

export function resetTemplateShowcase() {
    window.localStorage.removeItem(TEMPLATE_STORAGE_KEY);
    window.dispatchEvent(new Event("kivo:templates-change"));
    return normalizeShowcase(homeShowcase);
}
