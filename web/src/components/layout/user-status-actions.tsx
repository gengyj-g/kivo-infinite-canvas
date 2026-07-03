"use client";

import { useState } from "react";
import { Button, Dropdown } from "antd";
import { Keyboard, LogOut, Sparkles } from "lucide-react";

import { CreditsCenterModal } from "@/components/layout/credits-center-modal";
import { FakeLoginModal } from "@/components/layout/fake-login-modal";
import { useFakeAuth } from "@/hooks/use-fake-auth";

type UserStatusActionsProps = {
    showConfig?: boolean;
    variant?: "default" | "canvas";
    onOpenShortcuts?: () => void;
};

export function UserStatusActions({ showConfig = true, variant = "default", onOpenShortcuts }: UserStatusActionsProps) {
    const [loginOpen, setLoginOpen] = useState(false);
    const [creditsOpen, setCreditsOpen] = useState(false);
    const { hydrated, user, logout, refreshUser } = useFakeAuth();
    const naturalIconClass = "inline-flex size-7 shrink-0 items-center justify-center text-stone-600 transition hover:text-stone-950 dark:text-stone-300 dark:hover:text-white [&_svg]:size-4";

    return (
        <>
            <div className="inline-flex shrink-0 items-center gap-1">
                {hydrated && user ? (
                    <div className="mr-2 inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-1.5 text-sm font-semibold text-stone-950 dark:border-white/10 dark:bg-white/5 dark:text-stone-100">
                        <button type="button" onClick={() => setCreditsOpen(true)} className="inline-flex h-6 items-center gap-1 rounded-full border border-stone-300 bg-white px-2 transition hover:bg-stone-50 dark:border-white/10 dark:bg-black/30 dark:hover:bg-white/10" aria-label="打开积分中心" title="积分中心">
                            <span className="inline-flex items-center gap-1">
                                <Sparkles className="size-3.5" />
                                {user.credits.toLocaleString()}
                            </span>
                        </button>
                        <Dropdown
                            trigger={["click"]}
                            menu={{
                                items: [{ key: "logout", icon: <LogOut className="size-4" />, label: "退出登录", onClick: () => void logout() }],
                            }}
                        >
                            <button type="button" className="grid size-7 place-items-center rounded-full bg-stone-800 text-xs font-semibold text-white transition hover:bg-stone-700 dark:bg-stone-700" aria-label="用户菜单">
                                {user.nickname.slice(0, 1).toUpperCase()}
                            </button>
                        </Dropdown>
                    </div>
                ) : (
                    <Button className="mr-2 h-9 px-6 font-semibold" onClick={() => setLoginOpen(true)}>
                        登录/注册
                    </Button>
                )}
                {onOpenShortcuts ? (
                    <button type="button" className={naturalIconClass} onClick={onOpenShortcuts} aria-label="快捷键" title="快捷键">
                        <Keyboard className="size-4" />
                    </button>
                ) : null}
            </div>
            <FakeLoginModal open={loginOpen} onOpenChange={setLoginOpen} />
            {user ? <CreditsCenterModal open={creditsOpen} credits={user.credits} onOpenChange={setCreditsOpen} onRefreshCredits={refreshUser} /> : null}
        </>
    );
}
