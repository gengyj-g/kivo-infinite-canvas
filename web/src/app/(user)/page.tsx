"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, ImagePlus, Pause, Play, Plus, Video, Volume2, X } from "lucide-react";

import { FakeLoginModal } from "@/components/layout/fake-login-modal";
import { type HomeCreationMode, type HomeShowcaseCase } from "@/constant/home-showcase";
import { cn } from "@/lib/utils";
import { useFakeAuth } from "@/hooks/use-fake-auth";
import { defaultPromptForTemplate, readTemplateShowcase, type TemplateShowcase } from "@/lib/template-store";
import { saveWorkbenchDraft, type WorkbenchDraftReference } from "@/lib/workbench-draft";
import { uploadImage } from "@/services/image-storage";

function getCaseSpanClass(item: HomeShowcaseCase) {
    switch (item.span) {
        case "hero":
            return "col-span-2 row-span-2 md:col-span-3";
        case "wide":
            return "col-span-2";
        case "tall":
            return "row-span-2";
        case "square":
            return "col-span-1 row-span-1";
        default:
            return "";
    }
}

const IMAGE_ACCEPT = ".pjp,.jfif,.jpe,.jpeg,.jpg,.png,.webp,image/pjpeg,image/jpeg,image/png,image/webp";
const KIVO_IMAGE_MODEL = "image-generate";
const KIVO_VIDEO_MODEL = "video-generate";
const VIDEO_RESOLUTION_OPTIONS = ["720p", "480p", "1080p"];
const IMAGE_RESOLUTION_OPTIONS = ["2K", "1K", "4K"];
const SIZE_OPTIONS = ["16:9", "4:3", "3:4", "9:16", "21:9"];
const DURATION_OPTIONS = Array.from({ length: 11 }, (_, index) => `${index + 5}s`);
const IMAGE_FILE_EXTENSIONS = [".pjp", ".jfif", ".jpe", ".jpeg", ".jpg", ".png", ".webp"];

type ReferenceAttachment = {
    id: string;
    name: string;
    url: string;
};

function OptionSelect({ value, options, label, onChange }: { value: string; options: string[]; label: string; onChange: (value: string) => void }) {
    return (
        <label className="relative inline-flex h-9 items-center rounded-md border border-white/15 bg-transparent text-sm font-semibold text-stone-200 transition hover:bg-white/10">
            <span className="sr-only">{label}</span>
            <select value={value} onChange={(event) => onChange(event.target.value)} className="h-full appearance-none bg-transparent py-0 pl-3 pr-8 text-sm font-semibold text-stone-200 outline-none [&_option]:bg-[#1f1f1f] [&_option]:text-white" aria-label={label}>
                {options.map((option) => (
                    <option key={option} value={option}>
                        {option}
                    </option>
                ))}
            </select>
            <span className="pointer-events-none absolute right-3 text-[10px] text-stone-400">▼</span>
        </label>
    );
}

function CaseDetailDialog({
    item,
    prompt,
    references,
    size,
    resolution,
    duration,
    onPromptChange,
    onSizeChange,
    onResolutionChange,
    onDurationChange,
    onUpload,
    onRemoveReference,
    onGenerate,
    onClose,
}: {
    item: HomeShowcaseCase | null;
    prompt: string;
    references: ReferenceAttachment[];
    size: string;
    resolution: string;
    duration: string;
    onPromptChange: (value: string) => void;
    onSizeChange: (value: string) => void;
    onResolutionChange: (value: string) => void;
    onDurationChange: (value: string) => void;
    onUpload: (files?: FileList | null) => void;
    onRemoveReference: (id: string) => void;
    onGenerate: () => void;
    onClose: () => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!item && inputRef.current) inputRef.current.value = "";
    }, [item]);

    if (!item) return null;

    const allReferences = [{ id: `${item.id}-case`, name: item.title, url: item.thumbnailUrl || item.mediaUrl || "" }, ...(item.referenceUrls || []).map((url, index) => ({ id: `${item.id}-reference-${index}`, name: `参考图 ${index + 1}`, url })), ...references];
    const resolutionOptions = item.kind === "video" ? VIDEO_RESOLUTION_OPTIONS : IMAGE_RESOLUTION_OPTIONS;

    return (
        <div className="fixed inset-0 z-50 bg-black/72 p-2 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label={`${item.title} 案例详情`}>
            <div className="mx-auto grid h-full max-w-[1400px] overflow-hidden rounded-[22px] border border-white/10 bg-[#161616] shadow-[0_24px_120px_rgba(0,0,0,0.55)] lg:grid-cols-[1.12fr_0.88fr]">
                <section className="relative flex min-h-[360px] items-center justify-center bg-[#0d0d0d]">
                    {item.kind === "video" && item.mediaUrl?.startsWith("data:video") ? (
                        <video src={item.mediaUrl} className="h-full w-full object-contain" controls />
                    ) : (
                        <img src={item.previewUrl || item.mediaUrl || item.thumbnailUrl} alt={item.title} className="h-full w-full object-contain" />
                    )}
                    <div className="absolute inset-x-3 bottom-3 flex h-10 items-center gap-3 rounded-full bg-black/55 px-3 text-xs text-white/80 backdrop-blur">
                        <button type="button" className="grid size-7 place-items-center rounded-full bg-white/15 text-white" aria-label="暂停预览">
                            <Pause className="size-4 fill-current" />
                        </button>
                        <div className="h-1 min-w-0 flex-1 rounded-full bg-white/20">
                            <div className="h-full w-1 rounded-full bg-white" />
                        </div>
                        <span>0:00 / 0:00</span>
                        <Volume2 className="size-4" />
                    </div>
                </section>

                <section className="relative flex min-h-0 flex-col bg-[#1b1b1b] px-7 py-6 text-white">
                    <button type="button" onClick={onClose} className="absolute right-5 top-5 grid size-8 place-items-center rounded-full text-stone-400 transition hover:bg-white/10 hover:text-white" aria-label="关闭案例详情">
                        <X className="size-5" />
                    </button>

                    <div className="pr-10">
                        <h2 className="text-base font-semibold">替换或上传参考</h2>
                        <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
                            {allReferences.map((reference, index) => (
                                <div key={reference.id} className="group relative h-[88px] w-[86px] shrink-0">
                                    <img src={reference.url} alt={reference.name} className="h-[70px] w-[86px] rounded-md object-cover" />
                                    <p className="mt-1 text-center text-xs text-stone-500">图{index + 1}</p>
                                    {index > 0 ? (
                                        <button type="button" onClick={() => onRemoveReference(reference.id)} className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/65 text-white opacity-0 transition group-hover:opacity-100" aria-label={`移除 ${reference.name}`}>
                                            <X className="size-3" />
                                        </button>
                                    ) : null}
                                </div>
                            ))}
                            <button type="button" onClick={() => inputRef.current?.click()} className="flex h-[70px] w-[86px] shrink-0 flex-col items-center justify-center gap-2 rounded-md bg-white/[0.04] text-xs font-semibold text-stone-500 transition hover:bg-white/[0.08] hover:text-stone-200">
                                <Plus className="size-5" />
                                参考
                            </button>
                        </div>
                    </div>

                    <label className="mt-7 flex items-center justify-between text-base font-semibold" htmlFor="case-detail-prompt">
                        提示词
                        <button type="button" className="rounded-md border border-white/10 px-3 py-1.5 text-sm text-stone-400 transition hover:text-white">中文</button>
                    </label>
                    <textarea id="case-detail-prompt" value={prompt} onChange={(event) => onPromptChange(event.target.value)} className="mt-4 min-h-[280px] flex-1 rounded-xl border border-white/10 bg-transparent p-5 text-sm font-medium leading-7 text-stone-100 outline-none transition placeholder:text-stone-600 focus:border-white/25" />

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                        <OptionSelect label="尺寸" value={size} options={SIZE_OPTIONS} onChange={onSizeChange} />
                        <OptionSelect label="分辨率" value={resolution} options={resolutionOptions} onChange={onResolutionChange} />
                        {item.kind === "video" ? <OptionSelect label="时间" value={duration} options={DURATION_OPTIONS} onChange={onDurationChange} /> : null}
                        <button type="button" className="grid h-9 w-10 place-items-center rounded-md border border-white/15 text-stone-400 transition hover:bg-white/10 hover:text-white" aria-label="引用">
                            @
                        </button>
                        <div className="ml-auto flex items-center gap-3">
                            <button type="button" className="text-sm font-medium text-stone-500 transition hover:text-white">代理人⌄</button>
                            <button type="button" onClick={onGenerate} className="inline-flex h-10 min-w-24 items-center justify-center rounded-md bg-white px-8 text-sm font-semibold text-[#111827] transition hover:bg-stone-200">生成</button>
                        </div>
                    </div>
                    <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} multiple className="hidden" onChange={(event) => onUpload(event.target.files)} />
                </section>
            </div>
        </div>
    );
}

export default function IndexPage() {
    const router = useRouter();
    const { hydrated, user } = useFakeAuth();
    const mainRef = useRef<HTMLElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [showcase, setShowcase] = useState<TemplateShowcase>(() => readTemplateShowcase());
    const [mode, setMode] = useState<HomeCreationMode>("video");
    const [activeFilter, setActiveFilter] = useState("最新");
    const [loginOpen, setLoginOpen] = useState(false);
    const [composerPrompt, setComposerPrompt] = useState("");
    const [videoResolution, setVideoResolution] = useState("720p");
    const [imageResolution, setImageResolution] = useState("2K");
    const [size, setSize] = useState("16:9");
    const [duration, setDuration] = useState("5s");
    const [references, setReferences] = useState<Record<HomeCreationMode, ReferenceAttachment[]>>({ video: [], image: [] });
    const referencesRef = useRef(references);
    const [selectedCase, setSelectedCase] = useState<HomeShowcaseCase | null>(null);
    const [casePrompt, setCasePrompt] = useState("");
    const [caseResolution, setCaseResolution] = useState("720p");
    const [caseReferences, setCaseReferences] = useState<ReferenceAttachment[]>([]);
    const caseReferencesRef = useRef(caseReferences);
    const current = showcase[mode];
    const currentReferences = references[mode];

    useEffect(() => {
        if (hydrated && !user) setLoginOpen(true);
        if (hydrated && user) {
            setLoginOpen(false);
            requestAnimationFrame(() => mainRef.current?.scrollTo({ top: 0 }));
        }
    }, [hydrated, user]);

    useEffect(() => {
        setActiveFilter("最新");
        setComposerPrompt("");
    }, [mode]);

    useEffect(() => {
        const refresh = () => setShowcase(readTemplateShowcase());
        window.addEventListener("storage", refresh);
        window.addEventListener("kivo:templates-change", refresh);
        return () => {
            window.removeEventListener("storage", refresh);
            window.removeEventListener("kivo:templates-change", refresh);
        };
    }, []);

    const visibleCases = useMemo(() => {
        if (activeFilter === "最新") return current.cases;
        return current.cases.filter((item) => (item.type || item.category) === activeFilter);
    }, [activeFilter, current.cases]);

    useEffect(() => {
        referencesRef.current = references;
    }, [references]);

    useEffect(() => {
        caseReferencesRef.current = caseReferences;
    }, [caseReferences]);

    useEffect(() => {
        return () => {
            Object.values(referencesRef.current)
                .flat()
                .forEach((item) => URL.revokeObjectURL(item.url));
            caseReferencesRef.current.forEach((item) => URL.revokeObjectURL(item.url));
        };
    }, []);

    const uploadReferences = (files?: FileList | null) => {
        if (!files?.length) return;
        const limit = mode === "video" ? 5 : 16;
        const nextItems = Array.from(files)
            .filter((file) => file.type.startsWith("image/") || IMAGE_FILE_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension)))
            .map((file) => ({
                id: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
                name: file.name,
                url: URL.createObjectURL(file),
            }));
        setReferences((prev) => {
            const existing = prev[mode];
            const available = Math.max(limit - existing.length, 0);
            const accepted = nextItems.slice(0, available);
            nextItems.slice(available).forEach((item) => URL.revokeObjectURL(item.url));
            return { ...prev, [mode]: [...existing, ...accepted] };
        });
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const removeReference = (id: string) => {
        setReferences((prev) => {
            const removed = prev[mode].find((item) => item.id === id);
            if (removed) URL.revokeObjectURL(removed.url);
            return { ...prev, [mode]: prev[mode].filter((item) => item.id !== id) };
        });
    };

    const openCaseDetail = (item: HomeShowcaseCase) => {
        setSelectedCase(item);
        setCasePrompt(item.prompt || defaultPromptForTemplate(item));
        setSize(item.size || "16:9");
        setCaseResolution(item.resolution || (item.kind === "video" ? "720p" : "2K"));
        setDuration(item.kind === "video" ? item.duration || "15s" : duration);
        setCaseReferences((prev) => {
            prev.forEach((reference) => URL.revokeObjectURL(reference.url));
            return [];
        });
    };

    const closeCaseDetail = () => {
        setSelectedCase(null);
        setCaseReferences((prev) => {
            prev.forEach((reference) => URL.revokeObjectURL(reference.url));
            return [];
        });
    };

    const uploadCaseReferences = (files?: FileList | null) => {
        if (!files?.length || !selectedCase) return;
        const limit = selectedCase.kind === "video" ? 5 : 16;
        const nextItems = Array.from(files)
            .filter((file) => file.type.startsWith("image/") || IMAGE_FILE_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension)))
            .map((file) => ({
                id: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
                name: file.name,
                url: URL.createObjectURL(file),
            }));
        setCaseReferences((prev) => {
            const available = Math.max(limit - prev.length, 0);
            const accepted = nextItems.slice(0, available);
            nextItems.slice(available).forEach((item) => URL.revokeObjectURL(item.url));
            return [...prev, ...accepted];
        });
    };

    const removeCaseReference = (id: string) => {
        setCaseReferences((prev) => {
            const removed = prev.find((item) => item.id === id);
            if (removed) URL.revokeObjectURL(removed.url);
            return prev.filter((item) => item.id !== id);
        });
    };

    const attachmentToDraftReference = async (item: ReferenceAttachment): Promise<WorkbenchDraftReference> => {
        if (item.url.startsWith("blob:") || item.url.startsWith("data:")) {
            const stored = await uploadImage(item.url);
            return { id: item.id, name: item.name, type: stored.mimeType, dataUrl: stored.url, storageKey: stored.storageKey };
        }
        return { id: item.id, name: item.name, dataUrl: item.url, url: item.url };
    };

    const urlsToDraftReferences = (urls: string[] = []): WorkbenchDraftReference[] => urls.map((url, index) => ({ id: `${url}-${index}`, name: `参考图 ${index + 1}`, dataUrl: url, url }));

    const startWorkbenchTask = async (kind: HomeCreationMode, options: { prompt: string; size: string; resolution: string; duration?: string; references: WorkbenchDraftReference[]; source: "home" | "case" }) => {
        if (!user) {
            setLoginOpen(true);
            return;
        }
        saveWorkbenchDraft({
            kind,
            prompt: options.prompt,
            model: kind === "video" ? KIVO_VIDEO_MODEL : KIVO_IMAGE_MODEL,
            size: options.size,
            resolution: options.resolution,
            duration: options.duration,
            references: options.references,
            autoRun: true,
            source: options.source,
        });
        router.push(kind === "video" ? "/video" : "/image");
    };

    const startHomeTask = async () => {
        const draftReferences = await Promise.all(currentReferences.map(attachmentToDraftReference));
        await startWorkbenchTask(mode, {
            prompt: composerPrompt.trim() || current.prompt,
            size,
            resolution: mode === "video" ? videoResolution : imageResolution,
            duration: mode === "video" ? duration : undefined,
            references: draftReferences,
            source: "home",
        });
    };

    const startCaseTask = async () => {
        if (!selectedCase) return;
        const uploadedReferences = await Promise.all(caseReferences.map(attachmentToDraftReference));
        await startWorkbenchTask(selectedCase.kind, {
            prompt: casePrompt.trim() || defaultPromptForTemplate(selectedCase),
            size,
            resolution: caseResolution,
            duration: selectedCase.kind === "video" ? duration : undefined,
            references: [...urlsToDraftReferences(selectedCase.referenceUrls), ...uploadedReferences],
            source: "case",
        });
    };

    return (
        <main ref={mainRef} className="h-full overflow-y-auto bg-[#171717] text-white">
            <section className="mx-auto flex min-h-full w-full max-w-[1680px] flex-col px-5 pb-10 pt-20 sm:px-8 lg:px-12">
                <div className="mx-auto flex w-full max-w-[930px] flex-col items-center">
                    <h1 className="text-center text-3xl font-semibold tracking-normal text-white sm:text-4xl">{current.title}</h1>

                    <div className="mt-9 w-full rounded-[18px] border border-white/10 bg-[#1f1f1f] shadow-[0_18px_70px_rgba(0,0,0,0.35)] ring-1 ring-white/5">
                        <div className="flex h-12 items-center gap-8 border-b border-white/10 px-6 text-sm font-semibold">
                            <button type="button" onClick={() => setMode("video")} className={cn("relative h-full text-stone-500 transition hover:text-white", mode === "video" && "text-white after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-white")}>
                                视频智能体
                            </button>
                            <button type="button" onClick={() => setMode("image")} className={cn("relative h-full text-stone-500 transition hover:text-white", mode === "image" && "text-white after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-white")}>
                                图片智能体
                            </button>
                        </div>

                        <div className="grid min-h-[180px] gap-5 px-6 py-5 md:grid-cols-[96px_1fr_40px]">
                            <button type="button" onClick={() => fileInputRef.current?.click()} className="flex h-[86px] w-[86px] flex-col items-center justify-center gap-2 rounded-lg bg-white/[0.03] text-xs font-semibold text-stone-500 transition hover:bg-white/[0.06] hover:text-stone-200">
                                <Plus className="size-5" />
                                {current.uploadLabel}
                            </button>

                            <div className="flex min-w-0 flex-col justify-between gap-5">
                                {currentReferences.length ? (
                                    <div className="flex min-h-[58px] flex-wrap gap-2">
                                        {currentReferences.map((item) => (
                                            <div key={item.id} className="group relative flex h-14 w-28 overflow-hidden rounded-md border border-white/10 bg-white/[0.04]">
                                                <img src={item.url} alt={item.name} className="h-full w-14 shrink-0 object-cover" />
                                                <div className="min-w-0 flex-1 px-2 py-1.5">
                                                    <p className="truncate text-xs font-semibold text-stone-200">{item.name}</p>
                                                    <p className="mt-1 text-[11px] text-stone-500">本地图片</p>
                                                </div>
                                                <button type="button" onClick={() => removeReference(item.id)} className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100" aria-label={`移除 ${item.name}`}>
                                                    <X className="size-3" />
                                                </button>
                                            </div>
                                        ))}
                                        <button type="button" onClick={() => fileInputRef.current?.click()} className="grid h-14 w-14 place-items-center rounded-md border border-dashed border-white/15 bg-white/[0.03] text-stone-400 transition hover:border-white/35 hover:text-white" aria-label="继续上传参考图">
                                            <Plus className="size-4" />
                                        </button>
                                    </div>
                                ) : null}
                                <textarea value={composerPrompt} onChange={(event) => setComposerPrompt(event.target.value)} className="min-h-[72px] w-full bg-transparent text-sm leading-7 text-stone-300 outline-none placeholder:text-stone-500" placeholder={current.prompt} />
                                <div className="flex flex-wrap gap-2">
                                    {mode === "video" ? (
                                        <>
                                            <OptionSelect label="清晰度" value={videoResolution} options={VIDEO_RESOLUTION_OPTIONS} onChange={setVideoResolution} />
                                            <OptionSelect label="尺寸" value={size} options={SIZE_OPTIONS} onChange={setSize} />
                                            <OptionSelect label="时间" value={duration} options={DURATION_OPTIONS} onChange={setDuration} />
                                        </>
                                    ) : (
                                        <>
                                            <OptionSelect label="尺寸" value={size} options={SIZE_OPTIONS} onChange={setSize} />
                                            <OptionSelect label="分辨率" value={imageResolution} options={IMAGE_RESOLUTION_OPTIONS} onChange={setImageResolution} />
                                        </>
                                    )}
                                </div>
                            </div>

                            <button type="button" onClick={() => void startHomeTask()} className="self-end justify-self-end rounded-lg bg-white/10 p-2 text-stone-300 transition hover:bg-white hover:text-black" aria-label={mode === "video" ? "发起视频任务" : "发起生图任务"}>
                                <ArrowUp className="size-5" />
                            </button>
                            <input ref={fileInputRef} type="file" accept={IMAGE_ACCEPT} multiple className="hidden" onChange={(event) => uploadReferences(event.target.files)} />
                        </div>
                    </div>

                    <div className="hide-scrollbar mt-4 flex w-full flex-nowrap gap-3 overflow-x-auto py-3">
                        {current.filters.map((filter) => (
                            <button key={filter} type="button" onClick={() => setActiveFilter(filter)} className={cn("h-8 shrink-0 rounded-md border border-white/10 px-5 text-sm font-semibold text-stone-500 transition hover:border-white/20 hover:text-white", activeFilter === filter && "!border-white !bg-white !text-black hover:!text-black")}>
                                {filter}
                            </button>
                        ))}
                    </div>
                </div>

                <section className="mx-auto mt-7 w-full max-w-[1620px]">
                    <div className="grid auto-rows-[104px] grid-flow-dense grid-cols-2 content-start gap-3 sm:auto-rows-[112px] sm:grid-cols-4 md:grid-cols-8 lg:auto-rows-[122px] xl:grid-cols-10">
                        {visibleCases.map((item) => (
                            <button key={item.id} type="button" onClick={() => openCaseDetail(item)} className={cn("group relative min-h-0 overflow-hidden rounded-lg bg-stone-900 text-left", getCaseSpanClass(item))}>
                                <img src={item.thumbnailUrl} alt={item.title} className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-[1.04] group-hover:opacity-100" />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-black/0 opacity-0 transition group-hover:opacity-100" />
                                <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-xs font-semibold text-white opacity-0 backdrop-blur transition group-hover:opacity-100">
                                    {item.kind === "video" ? <Video className="size-3.5" /> : <ImagePlus className="size-3.5" />}
                                    {item.kind === "video" ? "视频案例" : "图片案例"}
                                </div>
                                {item.kind === "video" ? (
                                    <span className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur">
                                        <Play className="ml-0.5 size-4 fill-current" />
                                    </span>
                                ) : null}
                                <div className="absolute inset-x-0 bottom-0 translate-y-2 p-3 opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
                                    <p className="text-sm font-semibold text-white">{item.title}</p>
                                    <p className="mt-1 text-xs text-white/70">{item.type || item.category}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </section>

            </section>

            <FakeLoginModal open={loginOpen} forceLogin={!user} onOpenChange={setLoginOpen} />
            <CaseDetailDialog item={selectedCase} prompt={casePrompt} references={caseReferences} size={size} resolution={caseResolution} duration={duration} onPromptChange={setCasePrompt} onSizeChange={setSize} onResolutionChange={setCaseResolution} onDurationChange={setDuration} onUpload={uploadCaseReferences} onRemoveReference={removeCaseReference} onGenerate={() => void startCaseTask()} onClose={closeCaseDetail} />
        </main>
    );
}
