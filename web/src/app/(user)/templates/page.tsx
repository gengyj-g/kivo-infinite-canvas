"use client";

import { useMemo, useState } from "react";
import { App, Button, Input, Modal, Select, Tabs } from "antd";
import { ImagePlus, Plus, RotateCcw, Save, Trash2, Upload, Video } from "lucide-react";

import { type HomeCreationMode, type HomeShowcaseCase } from "@/constant/home-showcase";
import { readTemplateShowcase, resetTemplateShowcase, saveTemplateShowcase, type TemplateShowcase } from "@/lib/template-store";
import { cn } from "@/lib/utils";

const IMAGE_ACCEPT = ".pjp,.jfif,.jpe,.jpeg,.jpg,.png,.webp,image/pjpeg,image/jpeg,image/png,image/webp";
const VIDEO_ACCEPT = "video/mp4,video/webm,video/ogg,.mp4,.webm,.ogg";
const SIZE_OPTIONS = ["16:9", "4:3", "3:4", "9:16", "21:9"];
const VIDEO_RESOLUTION_OPTIONS = ["720p", "480p", "1080p"];
const IMAGE_RESOLUTION_OPTIONS = ["2K", "1K", "4K"];
const DURATION_OPTIONS = Array.from({ length: 11 }, (_, index) => `${index + 5}s`);

function emptyTemplate(kind: HomeCreationMode): HomeShowcaseCase {
    return {
        id: `${kind}-${crypto.randomUUID()}`,
        title: kind === "video" ? "新视频模板" : "新图片模板",
        kind,
        type: "最新",
        category: "最新",
        prompt: "",
        mediaUrl: "",
        thumbnailUrl: "",
        size: "16:9",
        resolution: kind === "video" ? "720p" : "2K",
        duration: kind === "video" ? "5s" : undefined,
        referenceUrls: [],
    };
}

function readFileAsDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

export default function TemplateAdminPage() {
    const { message } = App.useApp();
    const [mode, setMode] = useState<HomeCreationMode>("video");
    const [showcase, setShowcase] = useState<TemplateShowcase>(() => readTemplateShowcase());
    const [selectedId, setSelectedId] = useState(showcase.video.cases[0]?.id || "");
    const templates = showcase[mode].cases;
    const selected = useMemo(() => templates.find((item) => item.id === selectedId) || templates[0], [selectedId, templates]);
    const typeOptions = useMemo(() => Array.from(new Set(templates.map((item) => item.type || item.category || "最新"))).map((type) => ({ label: type, value: type })), [templates]);

    const switchMode = (nextMode: HomeCreationMode) => {
        setMode(nextMode);
        setSelectedId(showcase[nextMode].cases[0]?.id || "");
    };

    const updateSelected = (patch: Partial<HomeShowcaseCase>) => {
        if (!selected) return;
        setShowcase((prev) => ({
            ...prev,
            [mode]: {
                ...prev[mode],
                cases: prev[mode].cases.map((item) => (item.id === selected.id ? { ...item, ...patch, category: patch.type || item.type || item.category } : item)),
            },
        }));
    };

    const addTemplate = () => {
        const item = emptyTemplate(mode);
        setShowcase((prev) => ({
            ...prev,
            [mode]: { ...prev[mode], cases: [item, ...prev[mode].cases] },
        }));
        setSelectedId(item.id);
    };

    const deleteTemplate = () => {
        if (!selected) return;
        Modal.confirm({
            title: "删除模板",
            content: `确认删除「${selected.title}」吗？`,
            okText: "删除",
            okButtonProps: { danger: true },
            cancelText: "取消",
            onOk: () => {
                setShowcase((prev) => {
                    const nextCases = prev[mode].cases.filter((item) => item.id !== selected.id);
                    setSelectedId(nextCases[0]?.id || "");
                    return { ...prev, [mode]: { ...prev[mode], cases: nextCases } };
                });
            },
        });
    };

    const uploadMedia = async (file?: File) => {
        if (!file) return;
        const dataUrl = await readFileAsDataUrl(file);
        updateSelected({ mediaUrl: dataUrl, thumbnailUrl: dataUrl });
    };

    const uploadReferences = async (files?: FileList | null) => {
        if (!files?.length || !selected) return;
        const urls = await Promise.all(Array.from(files).map(readFileAsDataUrl));
        updateSelected({ referenceUrls: [...(selected.referenceUrls || []), ...urls] });
    };

    const removeReference = (url: string) => {
        if (!selected) return;
        updateSelected({ referenceUrls: (selected.referenceUrls || []).filter((item) => item !== url) });
    };

    const saveAll = () => {
        const saved = saveTemplateShowcase(showcase);
        setShowcase(saved);
        message.success("模板配置已保存");
    };

    const resetAll = () => {
        Modal.confirm({
            title: "恢复默认模板",
            content: "这会清空浏览器本地保存的模板配置。",
            okText: "恢复默认",
            cancelText: "取消",
            onOk: () => {
                const reset = resetTemplateShowcase();
                setShowcase(reset);
                setSelectedId(reset[mode].cases[0]?.id || "");
                message.success("已恢复默认模板");
            },
        });
    };

    return (
        <main className="h-full overflow-auto bg-[#151515] text-white">
            <div className="mx-auto flex min-h-full max-w-7xl flex-col gap-6 px-6 py-8">
                <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                    <div>
                        <p className="text-sm text-stone-500">管理员</p>
                        <h1 className="mt-2 text-2xl font-semibold">模板管理</h1>
                    </div>
                    <div className="flex gap-2">
                        <Button icon={<RotateCcw className="size-4" />} onClick={resetAll}>
                            恢复默认
                        </Button>
                        <Button type="primary" icon={<Save className="size-4" />} onClick={saveAll}>
                            保存配置
                        </Button>
                    </div>
                </header>

                <Tabs
                    activeKey={mode}
                    onChange={(key) => switchMode(key as HomeCreationMode)}
                    items={[
                        { key: "video", label: "视频模板" },
                        { key: "image", label: "图片模板" },
                    ]}
                />

                <div className="grid min-h-[680px] gap-6 lg:grid-cols-[320px_1fr]">
                    <aside className="min-h-0 rounded-lg border border-white/10 bg-[#1d1d1d] p-3">
                        <Button block icon={<Plus className="size-4" />} onClick={addTemplate}>
                            新增{mode === "video" ? "视频" : "图片"}模板
                        </Button>
                        <div className="mt-3 space-y-2">
                            {templates.map((item) => (
                                <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={cn("flex w-full gap-3 rounded-md border p-2 text-left transition", selected?.id === item.id ? "border-white/30 bg-white/10" : "border-white/5 bg-black/10 hover:bg-white/5")}>
                                    <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded bg-black/30">
                                        {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt={item.title} className="h-full w-full object-cover" /> : mode === "video" ? <Video className="size-5 text-stone-500" /> : <ImagePlus className="size-5 text-stone-500" />}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold">{item.title}</p>
                                        <p className="mt-1 text-xs text-stone-500">{item.type || item.category}</p>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </aside>

                    {selected ? (
                        <section className="grid gap-6 xl:grid-cols-[360px_1fr]">
                            <div className="rounded-lg border border-white/10 bg-[#1d1d1d] p-4">
                                <h2 className="text-base font-semibold">{mode === "video" ? "视频文件" : "图片文件"}</h2>
                                <div className="mt-4 aspect-video overflow-hidden rounded-lg bg-black/35">
                                    {selected.mediaUrl ? (
                                        selected.kind === "video" && selected.mediaUrl.startsWith("data:video") ? <video src={selected.mediaUrl} controls className="h-full w-full object-contain" /> : <img src={selected.mediaUrl} alt={selected.title} className="h-full w-full object-cover" />
                                    ) : (
                                        <div className="grid h-full place-items-center text-sm text-stone-500">{mode === "video" ? "上传视频文件" : "上传图片文件"}</div>
                                    )}
                                </div>
                                <label className="mt-4 flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-white/10 bg-white/5 text-sm font-semibold transition hover:bg-white/10">
                                    <Upload className="size-4" />
                                    上传{mode === "video" ? "视频文件" : "图片文件"}
                                    <input type="file" accept={mode === "video" ? VIDEO_ACCEPT : IMAGE_ACCEPT} className="hidden" onChange={(event) => void uploadMedia(event.target.files?.[0])} />
                                </label>

                                <h3 className="mt-6 text-sm font-semibold">参考图</h3>
                                <div className="mt-3 grid grid-cols-3 gap-2">
                                    {(selected.referenceUrls || []).map((url) => (
                                        <div key={url} className="group relative aspect-square overflow-hidden rounded-md bg-black/30">
                                            <img src={url} alt="参考图" className="h-full w-full object-cover" />
                                            <button type="button" onClick={() => removeReference(url)} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70 text-white opacity-0 transition group-hover:opacity-100">
                                                <Trash2 className="size-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                    <label className="grid aspect-square cursor-pointer place-items-center rounded-md border border-dashed border-white/15 bg-white/[0.03] text-stone-500 transition hover:text-white">
                                        <Plus className="size-5" />
                                        <input type="file" accept={IMAGE_ACCEPT} multiple className="hidden" onChange={(event) => void uploadReferences(event.target.files)} />
                                    </label>
                                </div>
                            </div>

                            <div className="rounded-lg border border-white/10 bg-[#1d1d1d] p-4">
                                <div className="grid gap-4 md:grid-cols-2">
                                    <label className="text-sm font-semibold">
                                        标题
                                        <Input value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} className="mt-2" />
                                    </label>
                                    <label className="text-sm font-semibold">
                                        类型
                                        <Select
                                            className="mt-2 w-full"
                                            showSearch
                                            value={selected.type || selected.category}
                                            options={typeOptions}
                                            onChange={(value) => updateSelected({ type: value })}
                                            onSearch={(value) => {
                                                if (value) updateSelected({ type: value });
                                            }}
                                            popupMatchSelectWidth={false}
                                        />
                                    </label>
                                    <label className="text-sm font-semibold">
                                        尺寸
                                        <Select className="mt-2 w-full" value={selected.size} options={SIZE_OPTIONS.map((value) => ({ value, label: value }))} onChange={(value) => updateSelected({ size: value })} />
                                    </label>
                                    <label className="text-sm font-semibold">
                                        分辨率
                                        <Select className="mt-2 w-full" value={selected.resolution} options={(mode === "video" ? VIDEO_RESOLUTION_OPTIONS : IMAGE_RESOLUTION_OPTIONS).map((value) => ({ value, label: value }))} onChange={(value) => updateSelected({ resolution: value })} />
                                    </label>
                                    {mode === "video" ? (
                                        <label className="text-sm font-semibold">
                                            时长
                                            <Select className="mt-2 w-full" value={selected.duration} options={DURATION_OPTIONS.map((value) => ({ value, label: value }))} onChange={(value) => updateSelected({ duration: value })} />
                                        </label>
                                    ) : null}
                                </div>

                                <label className="mt-5 block text-sm font-semibold">
                                    提示词
                                    <textarea value={selected.prompt || ""} onChange={(event) => updateSelected({ prompt: event.target.value })} className="mt-2 min-h-[280px] w-full rounded-md border border-white/10 bg-black/20 p-4 text-sm leading-7 text-stone-100 outline-none focus:border-white/25" />
                                </label>

                                <div className="mt-5 flex justify-between">
                                    <Button danger icon={<Trash2 className="size-4" />} onClick={deleteTemplate}>
                                        删除模板
                                    </Button>
                                    <Button type="primary" icon={<Save className="size-4" />} onClick={saveAll}>
                                        保存配置
                                    </Button>
                                </div>
                            </div>
                        </section>
                    ) : (
                        <section className="grid place-items-center rounded-lg border border-white/10 bg-[#1d1d1d] text-stone-500">暂无模板</section>
                    )}
                </div>
            </div>
        </main>
    );
}
