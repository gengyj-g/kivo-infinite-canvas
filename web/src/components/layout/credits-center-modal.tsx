"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { App, Button, Empty, Input, Modal, Select, Spin, Tabs, Tag } from "antd";
import { ArrowUpRight, CheckCircle2, CreditCard, RefreshCw, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

type Product = {
    id: number;
    productCode: string;
    productName: string;
    description?: string;
    points: number;
    price: number;
    discountRate?: number;
    customAmount: boolean;
    currency: string;
};

type MethodLimit = {
    available?: boolean;
    feeRate?: number;
    singleMin?: number;
    singleMax?: number;
};

type CashierInfo = {
    products: Product[];
    methods: Record<string, MethodLimit>;
    globalMin?: number;
    globalMax?: number;
    balanceRechargeMultiplier?: number;
};

type Order = {
    id: number;
    orderId?: number;
    merchantOrderNo?: string;
    outTradeNo?: string;
    status: string;
    amount?: number;
    payAmount?: number;
    paymentType?: string;
    payUrl?: string;
    qrCode?: string;
    expiresAt?: string;
    createdAt?: string;
    paidAt?: string;
    completedAt?: string;
};

type ListResult<T> = {
    items: T[];
    total: number;
    page: number;
    pageSize: number;
};

type Props = {
    open: boolean;
    credits: number;
    onOpenChange: (open: boolean) => void;
    onRefreshCredits: () => Promise<unknown>;
};

const paymentStatusOptions = [
    { value: "", label: "全部状态" },
    { value: "PENDING", label: "待支付" },
    { value: "PAID", label: "已支付" },
    { value: "COMPLETED", label: "已完成" },
    { value: "CANCELLED", label: "已取消" },
    { value: "EXPIRED", label: "已过期" },
    { value: "FAILED", label: "失败" },
];

export function CreditsCenterModal({ open, credits, onOpenChange, onRefreshCredits }: Props) {
    const { message } = App.useApp();
    const [activeTab, setActiveTab] = useState("recharge");
    const [cashierInfo, setCashierInfo] = useState<CashierInfo | null>(null);
    const [loadingInfo, setLoadingInfo] = useState(false);
    const [selectedProductCode, setSelectedProductCode] = useState("");
    const [selectedMethod, setSelectedMethod] = useState("");
    const [customAmount, setCustomAmount] = useState("");
    const [creatingOrder, setCreatingOrder] = useState(false);
    const [payingOrder, setPayingOrder] = useState<Order | null>(null);
    const [checkingOrder, setCheckingOrder] = useState(false);
    const [orders, setOrders] = useState<ListResult<Order> | null>(null);
    const [ordersLoading, setOrdersLoading] = useState(false);
    const [ordersStatus, setOrdersStatus] = useState("");
    const [details, setDetails] = useState<ListResult<Record<string, unknown>> | null>(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [redeemCode, setRedeemCode] = useState("");
    const [redeeming, setRedeeming] = useState(false);

    const products = cashierInfo?.products || [];
    const methods = useMemo(() => Object.entries(cashierInfo?.methods || {}).filter(([, method]) => method.available !== false), [cashierInfo]);
    const selectedProduct = products.find((item) => item.productCode === selectedProductCode) || products[0];
    const selectedAmount = selectedProduct?.customAmount ? Number(customAmount) || 0 : selectedProduct?.price || 0;
    const selectedPoints = selectedProduct?.customAmount ? Math.floor(selectedAmount * (cashierInfo?.balanceRechargeMultiplier || 1)) : selectedProduct?.points || 0;

    const requestJson = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
        const response = await fetch(url, { ...init, cache: "no-store" });
        const payload = (await response.json().catch(() => null)) as { message?: string } | T | null;
        const errorMessage = payload && typeof payload === "object" && "message" in payload ? String(payload.message || "") : "";
        if (!response.ok) throw new Error(errorMessage || "请求失败");
        return payload as T;
    }, []);

    const loadCashierInfo = useCallback(async () => {
        setLoadingInfo(true);
        try {
            const info = await requestJson<CashierInfo>("/api/credits/cashier-info");
            setCashierInfo(info);
            setSelectedProductCode((current) => current || info.products[0]?.productCode || "");
            setSelectedMethod((current) => current || Object.entries(info.methods || {}).find(([, method]) => method.available !== false)?.[0] || "");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取充值商品失败");
        } finally {
            setLoadingInfo(false);
        }
    }, [message, requestJson]);

    const loadOrders = useCallback(
        async (page = orders?.page || 1, status = ordersStatus) => {
            setOrdersLoading(true);
            try {
                const params = new URLSearchParams({ page: String(page), pageSize: "10" });
                if (status) params.set("status", status);
                setOrders(await requestJson<ListResult<Order>>(`/api/credits/orders?${params.toString()}`));
            } catch (error) {
                message.error(error instanceof Error ? error.message : "读取订单失败");
            } finally {
                setOrdersLoading(false);
            }
        },
        [message, orders?.page, ordersStatus, requestJson],
    );

    const loadDetails = useCallback(
        async (page = details?.page || 1) => {
            setDetailsLoading(true);
            try {
                const params = new URLSearchParams({ page: String(page), pageSize: "10" });
                setDetails(await requestJson<ListResult<Record<string, unknown>>>(`/api/credits/details?${params.toString()}`));
                await onRefreshCredits();
            } catch (error) {
                message.error(error instanceof Error ? error.message : "读取积分明细失败");
            } finally {
                setDetailsLoading(false);
            }
        },
        [details?.page, message, onRefreshCredits, requestJson],
    );

    useEffect(() => {
        if (!open) return;
        void loadCashierInfo();
        void onRefreshCredits().catch(() => undefined);
    }, [loadCashierInfo, onRefreshCredits, open]);

    const createOrder = useCallback(async () => {
        if (!selectedProduct || !selectedMethod) {
            message.warning("请选择充值商品和支付方式");
            return;
        }
        if (selectedAmount <= 0) {
            message.warning("请输入有效充值金额");
            return;
        }
        setCreatingOrder(true);
        try {
            const order = await requestJson<Order>("/api/credits/create-order", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    productCode: selectedProduct.productCode,
                    paymentType: selectedMethod,
                    amount: selectedAmount,
                }),
            });
            setPayingOrder(order);
            if (order.payUrl) window.open(order.payUrl, "_blank", "noopener,noreferrer");
            message.success("订单已创建");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "创建订单失败");
        } finally {
            setCreatingOrder(false);
        }
    }, [message, requestJson, selectedAmount, selectedMethod, selectedProduct]);

    const checkPayingOrder = useCallback(async () => {
        if (!payingOrder) return;
        setCheckingOrder(true);
        try {
            const order = await requestJson<Order>(`/api/credits/order-status?orderId=${payingOrder.id || payingOrder.orderId}`);
            setPayingOrder(order);
            if (order.status?.toUpperCase() === "COMPLETED") {
                await onRefreshCredits();
                message.success("支付已完成，积分已刷新");
            } else {
                message.info(`当前订单状态：${statusLabel(order.status)}`);
            }
        } catch (error) {
            message.error(error instanceof Error ? error.message : "查询订单失败");
        } finally {
            setCheckingOrder(false);
        }
    }, [message, onRefreshCredits, payingOrder, requestJson]);

    const submitRedeemCode = useCallback(async () => {
        const code = redeemCode.trim();
        if (!code) {
            message.warning("请输入兑换码");
            return;
        }
        setRedeeming(true);
        try {
            await requestJson<unknown>("/api/credits/redeem", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code }),
            });
            setRedeemCode("");
            await onRefreshCredits();
            if (details) await loadDetails(1);
            message.success("兑换成功，积分已刷新");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "兑换失败");
        } finally {
            setRedeeming(false);
        }
    }, [details, loadDetails, message, onRefreshCredits, redeemCode, requestJson]);

    const tabItems = [
        {
            key: "recharge",
            label: "积分充值",
            children: (
                <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
                    <div className="min-h-[360px]">
                        {loadingInfo ? (
                            <div className="grid h-72 place-items-center">
                                <Spin />
                            </div>
                        ) : products.length ? (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {products.map((product) => {
                                    const selected = product.productCode === selectedProduct?.productCode;
                                    return (
                                        <button
                                            type="button"
                                            key={product.productCode}
                                            onClick={() => {
                                                setSelectedProductCode(product.productCode);
                                                setCustomAmount(product.customAmount ? "" : String(product.price));
                                            }}
                                            className={cn("min-h-32 rounded-lg border p-4 text-left transition", selected ? "border-white bg-white text-black shadow-[0_0_0_1px_rgba(255,255,255,0.55)]" : "border-white/10 bg-white/[0.04] text-white hover:border-white/30 hover:bg-white/[0.08]")}
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <div className="text-base font-semibold">{product.productName}</div>
                                                    <div className={cn("mt-1 text-xs", selected ? "text-black/60" : "text-white/45")}>{product.productCode}</div>
                                                </div>
                                                {product.discountRate ? <Tag color={selected ? "default" : "gold"}>{discountText(product.discountRate)}</Tag> : null}
                                            </div>
                                            <div className="mt-5 flex items-end justify-between">
                                                <div>
                                                    <div className="text-2xl font-semibold">{product.customAmount ? "自定义" : product.points.toLocaleString()}</div>
                                                    <div className={cn("text-xs", selected ? "text-black/60" : "text-white/45")}>积分到账</div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-lg font-semibold">{formatMoney(product.price, product.currency)}</div>
                                                    <div className={cn("text-xs", selected ? "text-black/60" : "text-white/45")}>支付金额</div>
                                                </div>
                                            </div>
                                            {product.description ? <div className={cn("mt-3 line-clamp-2 text-xs", selected ? "text-black/55" : "text-white/45")}>{product.description}</div> : null}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <Empty description="暂无可购买商品" />
                        )}
                    </div>

                    <aside className="rounded-lg border border-white/10 bg-[#101010] p-4 text-white">
                        <div className="flex items-center justify-between">
                            <div>
                                <div className="text-sm text-white/50">当前积分</div>
                                <div className="mt-1 text-3xl font-semibold">{credits.toLocaleString()}</div>
                            </div>
                            <button type="button" onClick={() => void onRefreshCredits()} className="grid size-9 place-items-center rounded-md border border-white/10 text-white/70 hover:bg-white/10" aria-label="刷新积分">
                                <RefreshCw className="size-4" />
                            </button>
                        </div>

                        {selectedProduct?.customAmount ? (
                            <label className="mt-5 block">
                                <span className="text-xs text-white/50">充值金额</span>
                                <Input value={customAmount} onChange={(event) => setCustomAmount(event.target.value.replace(/[^\d.]/g, ""))} className="mt-2" placeholder="请输入金额" />
                            </label>
                        ) : null}

                        <div className="mt-5">
                            <div className="mb-2 text-xs text-white/50">支付方式</div>
                            <div className="grid gap-2">
                                {methods.map(([key, method]) => (
                                    <button key={key} type="button" onClick={() => setSelectedMethod(key)} className={cn("flex items-center justify-between rounded-md border px-3 py-2 text-sm transition", selectedMethod === key ? "border-white bg-white text-black" : "border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]")}>
                                        <span>{methodLabel(key)}</span>
                                        <span className={selectedMethod === key ? "text-black/55" : "text-white/45"}>{method.feeRate ? `手续费 ${(method.feeRate * 100).toFixed(2)}%` : "推荐"}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-5 space-y-2 rounded-md bg-white/[0.04] p-3 text-sm">
                            <div className="flex justify-between text-white/55">
                                <span>选择商品</span>
                                <span>{selectedProduct?.productName || "--"}</span>
                            </div>
                            <div className="flex justify-between text-white/55">
                                <span>预计到账</span>
                                <span>{selectedPoints.toLocaleString()} 积分</span>
                            </div>
                            <div className="flex justify-between text-base font-semibold">
                                <span>应付</span>
                                <span>{formatMoney(selectedAmount, selectedProduct?.currency || "CNY")}</span>
                            </div>
                        </div>
                        <Button type="primary" block className="mt-4 h-10" loading={creatingOrder} onClick={createOrder} icon={<CreditCard className="size-4" />}>
                            立即充值
                        </Button>

                        {payingOrder ? (
                            <div className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm">
                                <div className="flex items-center gap-2 font-semibold text-emerald-100">
                                    <CheckCircle2 className="size-4" />
                                    订单已创建
                                </div>
                                <div className="mt-2 text-white/60">订单号：{payingOrder.merchantOrderNo || payingOrder.outTradeNo || payingOrder.id}</div>
                                <div className="mt-1 text-white/60">状态：{statusLabel(payingOrder.status)}</div>
                                {isImageLikeQr(payingOrder.qrCode) ? <img src={payingOrder.qrCode} alt="支付二维码" className="mt-3 size-36 rounded bg-white p-2" /> : null}
                                <div className="mt-3 flex gap-2">
                                    {payingOrder.payUrl ? (
                                        <Button size="small" href={payingOrder.payUrl} target="_blank" icon={<ArrowUpRight className="size-3.5" />}>
                                            打开支付
                                        </Button>
                                    ) : null}
                                    <Button size="small" loading={checkingOrder} onClick={checkPayingOrder}>
                                        查询状态
                                    </Button>
                                </div>
                            </div>
                        ) : null}
                    </aside>
                </div>
            ),
        },
        {
            key: "orders",
            label: "充值订单",
            children: (
                <DataPanel
                    loading={ordersLoading}
                    empty={!orders?.items.length}
                    header={
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Select value={ordersStatus} onChange={(value) => { setOrdersStatus(value); void loadOrders(1, value); }} options={paymentStatusOptions} className="w-36" />
                            <Button icon={<RefreshCw className="size-4" />} onClick={() => void loadOrders()} loading={ordersLoading}>刷新</Button>
                        </div>
                    }
                    footer={<Pagination page={orders?.page || 1} pageSize={orders?.pageSize || 10} total={orders?.total || 0} loading={ordersLoading} onChange={loadOrders} />}
                >
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="text-white/45">
                            <tr>
                                <th className="py-2">订单号</th>
                                <th>状态</th>
                                <th>金额</th>
                                <th>支付方式</th>
                                <th>时间</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(orders?.items || []).map((order) => (
                                <tr key={order.id} className="border-t border-white/10">
                                    <td className="py-3 font-medium">{order.outTradeNo || order.merchantOrderNo || order.id}</td>
                                    <td><Tag>{statusLabel(order.status)}</Tag></td>
                                    <td>{formatMoney(order.payAmount || order.amount || 0, "CNY")}</td>
                                    <td>{methodLabel(order.paymentType || "")}</td>
                                    <td>{formatDate(order.createdAt || order.paidAt || order.completedAt)}</td>
                                    <td>{order.payUrl ? <Button size="small" href={order.payUrl} target="_blank">支付</Button> : <Button size="small" onClick={() => setPayingOrder(order)}>查看</Button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </DataPanel>
            ),
        },
        {
            key: "details",
            label: "消耗明细",
            children: (
                <DataPanel loading={detailsLoading} empty={!details?.items.length} header={<Button icon={<RefreshCw className="size-4" />} onClick={() => void loadDetails()} loading={detailsLoading}>刷新</Button>} footer={<Pagination page={details?.page || 1} pageSize={details?.pageSize || 10} total={details?.total || 0} loading={detailsLoading} onChange={loadDetails} />}>
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="text-white/45">
                            <tr>
                                <th className="py-2">模型/来源</th>
                                <th>摘要</th>
                                <th>消耗</th>
                                <th>时间</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(details?.items || []).map((item, index) => {
                                const cells = creditDetailCells(item);
                                return (
                                    <tr key={`${cells.timestamp}-${index}`} className="border-t border-white/10">
                                        <td className="py-3 font-medium">{cells.model}</td>
                                        <td className="max-w-[380px] truncate text-white/60" title={cells.summary}>{cells.summary}</td>
                                        <td className="font-semibold text-rose-200">{cells.cost}</td>
                                        <td>{cells.timestamp}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </DataPanel>
            ),
        },
        {
            key: "redeem",
            label: "兑换码",
            children: (
                <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
                    <div className="rounded-lg border border-white/10 bg-white/[0.03] p-5 text-white">
                        <div className="max-w-xl">
                            <h3 className="text-lg font-semibold">兑换积分</h3>
                            <p className="mt-2 text-sm leading-6 text-white/50">输入后台发放的兑换码，兑换成功后会立即刷新当前积分。兑换记录可在消耗明细里查看。</p>
                            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                                <Input
                                    value={redeemCode}
                                    onChange={(event) => setRedeemCode(event.target.value)}
                                    onPressEnter={() => void submitRedeemCode()}
                                    placeholder="请输入兑换码"
                                    disabled={redeeming}
                                    className="h-10"
                                />
                                <Button type="primary" className="h-10 px-8" loading={redeeming} onClick={() => void submitRedeemCode()}>
                                    立即兑换
                                </Button>
                            </div>
                        </div>
                    </div>
                    <aside className="rounded-lg border border-white/10 bg-[#101010] p-4 text-white">
                        <div className="text-sm text-white/50">当前积分</div>
                        <div className="mt-1 text-3xl font-semibold">{credits.toLocaleString()}</div>
                        <Button block className="mt-5" icon={<RefreshCw className="size-4" />} onClick={() => void onRefreshCredits()}>
                            刷新积分
                        </Button>
                    </aside>
                </div>
            ),
        },
    ];

    return (
        <Modal
            open={open}
            onCancel={() => onOpenChange(false)}
            footer={null}
            width={1120}
            centered
            title={
                <div className="flex items-center gap-2">
                    <Sparkles className="size-5" />
                    <span>积分中心</span>
                </div>
            }
            className="kivo-credits-modal"
        >
            <div className="rounded-lg bg-[#0b0b0b] p-4 text-white">
                <Tabs activeKey={activeTab} onChange={(key) => { setActiveTab(key); if (key === "orders") void loadOrders(1); if (key === "details") void loadDetails(1); }} items={tabItems} />
            </div>
        </Modal>
    );
}

function DataPanel({ loading, empty, header, footer, children }: { loading: boolean; empty: boolean; header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
    return (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-4 text-white">
            {header ? <div className="mb-4">{header}</div> : null}
            {loading ? (
                <div className="grid h-52 place-items-center"><Spin /></div>
            ) : empty ? (
                <Empty description={<span className="text-white/45">暂无数据</span>} />
            ) : (
                <div className="overflow-x-auto">{children}</div>
            )}
            {footer ? <div className="mt-4">{footer}</div> : null}
        </div>
    );
}

function Pagination({ page, pageSize, total, loading, onChange }: { page: number; pageSize: number; total: number; loading: boolean; onChange: (page: number) => void }) {
    const hasNext = page * pageSize < total;
    return (
        <div className="flex items-center justify-between text-sm text-white/45">
            <span>共 {total} 条，第 {page} 页</span>
            <div className="flex gap-2">
                <Button size="small" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>上一页</Button>
                <Button size="small" disabled={loading || !hasNext} onClick={() => onChange(page + 1)}>下一页</Button>
            </div>
        </div>
    );
}

function formatMoney(value: number, currency: string) {
    const symbol = currency === "CNY" ? "¥" : `${currency} `;
    return `${symbol}${(Number(value) || 0).toFixed(2)}`;
}

function discountText(rate: number) {
    if (rate > 0 && rate < 1) return `${(rate * 10).toFixed(1)}折`;
    return "优惠";
}

function methodLabel(value: string) {
    const normalized = value.toLowerCase();
    if (normalized.includes("wx") || normalized.includes("wechat")) return "微信支付";
    if (normalized.includes("ali")) return "支付宝";
    if (normalized.includes("stripe") || normalized.includes("card")) return "银行卡";
    return value || "--";
}

function statusLabel(value: string) {
    const normalized = (value || "").toUpperCase();
    if (normalized === "PENDING") return "待支付";
    if (normalized === "PAID") return "已支付";
    if (normalized === "COMPLETED") return "已完成";
    if (normalized === "CANCELLED") return "已取消";
    if (normalized === "EXPIRED") return "已过期";
    if (normalized === "FAILED") return "失败";
    return value || "--";
}

function formatDate(value?: string) {
    if (!value) return "--";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return value;
    return date.toLocaleString("zh-CN", { hour12: false });
}

function isImageLikeQr(value?: string) {
    return Boolean(value && (/^data:image\//i.test(value) || /^https?:\/\//i.test(value)));
}

function stringField(record: Record<string, unknown>, keys: string[]) {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === "string" && value.trim()) return value.trim();
        if (typeof value === "number" && Number.isFinite(value)) return String(value);
    }
    return "";
}

function creditDetailCells(item: Record<string, unknown>) {
    const model = stringField(item, ["model", "model_name", "modelName", "source", "reason"]) || "--";
    const summary = stringField(item, ["summary", "description", "prompt", "message", "reason"]) || "--";
    const cost = stringField(item, ["points", "credits", "amount", "cost_usd", "costUsd", "used"]) || "0";
    const timestamp = formatDate(stringField(item, ["created_at", "createdAt", "timestamp", "time"]));
    return { model, summary, cost, timestamp };
}
