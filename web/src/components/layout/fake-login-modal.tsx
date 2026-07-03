"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { App, Modal } from "antd";
import { Eye, EyeOff, Lock, Phone, ShieldCheck, User, X } from "lucide-react";

import { loginFakeUser, registerKivoUser, sendKivoAuthCode } from "@/hooks/use-fake-auth";
import { cn } from "@/lib/utils";

type FakeLoginModalProps = {
    open: boolean;
    forceLogin?: boolean;
    onOpenChange: (open: boolean) => void;
};

type AuthMode = "login" | "register";

type AuthForm = {
    username: string;
    account: string;
    password: string;
    code: string;
};

const initialForm: AuthForm = {
    username: "",
    account: "",
    password: "",
    code: "",
};

export function FakeLoginModal({ open, forceLogin = false, onOpenChange }: FakeLoginModalProps) {
    const { message } = App.useApp();
    const [mode, setMode] = useState<AuthMode>("login");
    const [form, setForm] = useState<AuthForm>(initialForm);
    const [agreed, setAgreed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [sendingCode, setSendingCode] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const isLogin = mode === "login";
    const accountValid = useMemo(() => form.account.trim().length > 0, [form.account]);
    const passwordValid = useMemo(() => form.password.length > 0, [form.password]);
    const phoneValid = useMemo(() => /^1[3-9]\d{9}$/.test(form.account.trim()), [form.account]);
    const registerValid = form.username.trim() && phoneValid && passwordValid && form.code.trim();
    const canSubmit = Boolean(isLogin ? accountValid && passwordValid && agreed : registerValid && agreed);

    const updateField = (field: keyof AuthForm, value: string) => {
        setForm((current) => ({ ...current, [field]: field === "password" ? value : value.trim() }));
    };

    const switchMode = (nextMode: AuthMode) => {
        setMode(nextMode);
        setForm((current) => ({ ...current, password: "", code: "" }));
    };

    const sendCode = async () => {
        if (!phoneValid) {
            message.warning("请输入有效手机号");
            return;
        }
        setSendingCode(true);
        try {
            const notice = await sendKivoAuthCode(form.account);
            message.success(notice || "验证码已发送");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "验证码发送失败");
        } finally {
            setSendingCode(false);
        }
    };

    const submit = async () => {
        if (!canSubmit || loading) return;
        setLoading(true);
        try {
            if (isLogin) {
                await loginFakeUser(form.account, form.password);
                message.success("登录成功，已同步 sub2api 配置");
            } else {
                await registerKivoUser({
                    username: form.username,
                    account: form.account,
                    password: form.password,
                    code: form.code,
                });
                message.success("注册成功，已同步 sub2api 配置");
            }
            setForm(initialForm);
            onOpenChange(false);
        } catch (error) {
            message.error(error instanceof Error ? error.message : isLogin ? "登录失败" : "注册失败");
        } finally {
            setLoading(false);
        }
    };

    const close = () => {
        if (forceLogin || loading) return;
        onOpenChange(false);
    };

    return (
        <Modal
            open={open}
            centered
            footer={null}
            width={476}
            className="kivo-login-modal"
            rootClassName="kivo-login-modal-root"
            closable={!forceLogin}
            closeIcon={<X className="size-5 text-[#111827]" />}
            onCancel={close}
            destroyOnHidden
            styles={{
                mask: { backgroundColor: "rgba(0,0,0,0.68)" },
                body: { color: "#111827" },
            }}
        >
            <div className="pt-2">
                <h2 className="text-2xl font-semibold tracking-normal text-[#111827]">{isLogin ? "欢迎登录KIVO" : "注册KIVO账号"}</h2>
                <p className="mt-2 text-sm text-[#6b7280]">{isLogin ? "使用账号和密码登录，系统会自动同步 sub2api Key。" : "注册后会自动登录，并同步后台分配的 sub2api Key。"}</p>

                <div className="mt-7 grid grid-cols-2 rounded-md bg-[#f1f1f1] p-1 text-sm font-semibold">
                    <button type="button" onClick={() => switchMode("login")} className={cn("h-9 rounded text-[#6b7280] transition", isLogin && "bg-white text-[#111827] shadow-sm")}>
                        登录
                    </button>
                    <button type="button" onClick={() => switchMode("register")} className={cn("h-9 rounded text-[#6b7280] transition", !isLogin && "bg-white text-[#111827] shadow-sm")}>
                        注册
                    </button>
                </div>

                {!isLogin ? (
                    <AuthField label="用户名" icon={<User className="size-4" />}>
                        <input value={form.username} onChange={(event) => updateField("username", event.target.value)} placeholder="请输入用户名" disabled={loading} className="kivo-auth-input" />
                    </AuthField>
                ) : null}

                <AuthField label={isLogin ? "账号" : "手机号"} icon={isLogin ? <User className="size-4" /> : <Phone className="size-4" />}>
                    <input value={form.account} onChange={(event) => updateField("account", event.target.value)} placeholder={isLogin ? "请输入账号或手机号" : "请输入手机号"} disabled={loading || sendingCode} className="kivo-auth-input" />
                </AuthField>

                <AuthField label="密码" icon={<Lock className="size-4" />}>
                    <input
                        value={form.password}
                        type={showPassword ? "text" : "password"}
                        onChange={(event) => updateField("password", event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && canSubmit) void submit();
                        }}
                        placeholder="请输入密码"
                        disabled={loading}
                        className="kivo-auth-input pr-10"
                    />
                    <button type="button" onClick={() => setShowPassword((visible) => !visible)} disabled={loading} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9ca3af] transition hover:text-[#111827]" aria-label={showPassword ? "隐藏密码" : "显示密码"}>
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                </AuthField>

                {!isLogin ? (
                    <label className="mt-5 block text-sm font-medium text-[#111827]" htmlFor="kivo-register-code">
                        验证码
                        <div className="mt-3 flex gap-3">
                            <div className="relative min-w-0 flex-1">
                                <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9ca3af]" />
                                <input id="kivo-register-code" value={form.code} onChange={(event) => updateField("code", event.target.value)} placeholder="请输入验证码" disabled={loading} className="kivo-auth-input pl-10" />
                            </div>
                            <button type="button" onClick={() => void sendCode()} disabled={loading || sendingCode || !phoneValid} className="h-10 shrink-0 rounded-md border border-[#e5e7eb] bg-white px-4 text-sm font-medium text-[#6b7280] transition hover:text-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
                                {sendingCode ? "发送中" : "发送验证码"}
                            </button>
                        </div>
                    </label>
                ) : null}

                <button type="button" disabled={!canSubmit || loading} onClick={() => void submit()} className="mt-8 h-12 w-full rounded-md bg-[#dfe3e6] text-sm font-medium text-white transition enabled:bg-[#111827] enabled:hover:bg-black disabled:cursor-not-allowed">
                    {loading ? "处理中" : isLogin ? "登录" : "注册"}
                </button>

                <label className="mt-5 flex items-start gap-2 text-sm text-[#111827]" htmlFor="kivo-login-agreement">
                    <input id="kivo-login-agreement" type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 size-4 appearance-none rounded border border-[#9ca3af] bg-white checked:bg-[#111827]" />
                    <span>
                        已阅读并同意<span className="font-semibold">用户服务协议、隐私政策、AI功能使用须知</span>
                    </span>
                </label>
            </div>
        </Modal>
    );
}

function AuthField({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
    return (
        <label className="mt-5 block text-sm font-medium text-[#111827]">
            {label}
            <div className="relative mt-3">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]">{icon}</span>
                {children}
            </div>
        </label>
    );
}
