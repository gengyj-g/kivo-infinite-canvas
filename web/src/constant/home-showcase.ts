import { desktopCommercialImageTemplates, desktopCommercialVideoTemplates } from "@/constant/desktop-commercial-templates";

export type HomeCreationMode = "video" | "image";

export type HomeShowcaseCase = {
    id: string;
    title: string;
    kind: HomeCreationMode;
    type?: string;
    category?: string;
    prompt?: string;
    mediaUrl?: string;
    thumbnailUrl: string;
    previewUrl?: string;
    size?: string;
    resolution?: string;
    duration?: string;
    referenceUrls?: string[];
    span?: "tall" | "wide" | "hero" | "square";
};

export type HomeShowcaseGroup = {
    title: string;
    uploadLabel: string;
    prompt: string;
    filters: string[];
    cases: HomeShowcaseCase[];
};

function filtersFromCases(cases: HomeShowcaseCase[]) {
    return ["最新", ...Array.from(new Set(cases.map((item) => item.type || item.category).filter((type): type is string => Boolean(type))))];
}

// 首页案例配置：默认同步 KIVO 桌面端商业图片、商业视频模板。
// 在 /templates 管理页可继续上传封面/参考图、修改提示词与分类。
export const homeShowcase: Record<HomeCreationMode, HomeShowcaseGroup> = {
    video: {
        title: "今天想创建什么视频",
        uploadLabel: "参考",
        prompt: "上传参考图、视频或音频后，可直接进入视频创作台执行。",
        filters: filtersFromCases(desktopCommercialVideoTemplates),
        cases: desktopCommercialVideoTemplates,
    },
    image: {
        title: "今天想创建什么图片",
        uploadLabel: "图片",
        prompt: "上传产品、人物或场景参考图后，可直接进入生图工作台执行。",
        filters: filtersFromCases(desktopCommercialImageTemplates),
        cases: desktopCommercialImageTemplates,
    },
};
