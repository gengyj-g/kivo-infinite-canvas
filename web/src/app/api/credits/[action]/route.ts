import { NextRequest, NextResponse } from "next/server";

const DEFAULT_BACKEND_API_BASE_URL = process.env.KIVO_BACKEND_API_BASE_URL || "http://111.228.61.220:8090/api/v1";
const DEFAULT_SUB2API_BASE_URL = process.env.KIVO_SUB2API_BASE_URL || "http://111.228.61.220:8090";
const KIVO_CASHIER_MERCHANT_ID = "KIVO";

type CreditsAction = "balance" | "details" | "cashier-info" | "create-order" | "orders" | "order-status" | "redeem";

export async function GET(request: NextRequest, context: { params: Promise<{ action: string }> }) {
    const { action } = await context.params;
    if (!isCreditsAction(action)) return jsonError("Unsupported credits action", 404);
    try {
        if (action === "balance") return NextResponse.json(await getBalance(request));
        if (action === "details") return NextResponse.json(await getCreditDetails(request));
        if (action === "cashier-info") return NextResponse.json(await getCashierInfo(request));
        if (action === "orders") return NextResponse.json(await listOrders(request));
        if (action === "order-status") return NextResponse.json(await getOrderStatus(request));
        return jsonError("Use POST for this action", 405);
    } catch (error) {
        return jsonError(error instanceof Error ? error.message : "积分接口请求失败", 400);
    }
}

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
    const { action } = await context.params;
    if (!isCreditsAction(action)) return jsonError("Unsupported credits action", 404);
    try {
        if (action === "create-order") return NextResponse.json(await createOrder(request));
        if (action === "redeem") return NextResponse.json(await redeemCode(request));
        return jsonError("Use GET for this action", 405);
    } catch (error) {
        return jsonError(error instanceof Error ? error.message : "积分接口请求失败", 400);
    }
}

function isCreditsAction(value: string): value is CreditsAction {
    return ["balance", "details", "cashier-info", "create-order", "orders", "order-status", "redeem"].includes(value);
}

function jsonError(message: string, status: number) {
    return NextResponse.json({ message }, { status });
}

function backendCredentials(request: NextRequest) {
    const baseUrl = request.cookies.get("kivo_backend_base_url")?.value || DEFAULT_BACKEND_API_BASE_URL;
    const accessToken = request.cookies.get("kivo_access_token")?.value || "";
    if (!accessToken) throw new Error("请先登录后查看积分");
    return { baseUrl: baseUrl.replace(/\/+$/, ""), accessToken };
}

function cashierCredentials(request: NextRequest) {
    const baseUrl = normalizeCashierBaseUrl(request.cookies.get("kivo_cashier_base_url")?.value || DEFAULT_SUB2API_BASE_URL);
    const apiKey = request.cookies.get("kivo_api_key")?.value || "";
    if (!apiKey) throw new Error("请先登录后充值积分");
    return { baseUrl, apiKey };
}

function normalizeCashierBaseUrl(input: string) {
    const raw = input.trim().replace(/\/+$/, "");
    if (!raw) return DEFAULT_SUB2API_BASE_URL;
    if (/\/api\/v1$/i.test(raw)) return raw.replace(/\/api\/v1$/i, "");
    if (/\/v1$/i.test(raw)) return raw.replace(/\/v1$/i, "");
    return raw;
}

async function parseJsonSafe(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
    if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        for (const key of ["reason", "detail", "message", "msg", "error"]) {
            const value = record[key];
            if (typeof value === "string" && value.trim()) return value.trim();
            if (value && typeof value === "object") {
                const nested = value as Record<string, unknown>;
                const nestedText = nested.msg || nested.message || nested.detail;
                if (typeof nestedText === "string" && nestedText.trim()) return nestedText.trim();
            }
        }
    }
    return fallback;
}

function unwrapEnvelope(payload: unknown): unknown {
    if (!payload || typeof payload !== "object") return payload;
    const envelope = payload as Record<string, unknown>;
    if ("code" in envelope) {
        const code = String(envelope.code ?? "");
        if (code !== "0" && code !== "10") throw new Error(extractErrorMessage(envelope, "请求失败"));
        return envelope.data ?? null;
    }
    if (envelope.success === false) throw new Error(extractErrorMessage(envelope, "请求失败"));
    return envelope.data ?? payload;
}

async function requestBackendJson(request: NextRequest, path: string) {
    const { baseUrl, accessToken } = backendCredentials(request);
    const response = await fetch(`${baseUrl}${path}`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, `${response.status} ${response.statusText}`.trim()));
    return unwrapEnvelope(payload);
}

async function requestCashierJson(request: NextRequest, path: string, init?: RequestInit) {
    const { baseUrl, apiKey } = cashierCredentials(request);
    const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${apiKey}`,
            ...(init?.body ? { "Content-Type": "application/json" } : {}),
            ...init?.headers,
        },
        cache: "no-store",
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, `${response.status} ${response.statusText}`.trim()));
    return unwrapEnvelope(payload);
}

function firstString(record: Record<string, unknown>, keys: string[]) {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === "string" && value.trim()) return value.trim();
        if (typeof value === "number" && Number.isFinite(value)) return String(value);
    }
    return "";
}

function firstNumber(record: Record<string, unknown>, keys: string[]) {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === "number" && Number.isFinite(value)) return value;
        if (typeof value === "string" && value.trim()) {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) return parsed;
        }
    }
    return 0;
}

async function getBalance(request: NextRequest) {
    const payload = await requestBackendJson(request, "/users/me");
    const user = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const credits = Math.max(0, Math.floor(firstNumber(user, ["points", "credits", "balance"])));
    return { user, credits };
}

function buildCreditDetailsPath(searchParams: URLSearchParams) {
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || searchParams.get("page_size")) || 20));
    const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
        sort_by: searchParams.get("sortBy") || "created_at",
        sort_order: searchParams.get("sortOrder") === "asc" ? "asc" : "desc",
        timezone: searchParams.get("timezone") || "Asia/Shanghai",
    });
    if (searchParams.get("startDate")) params.set("start_date", searchParams.get("startDate") || "");
    if (searchParams.get("endDate")) params.set("end_date", searchParams.get("endDate") || "");
    return { page, pageSize, path: `/users/sub2api/usage?${params.toString()}` };
}

async function getCreditDetails(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const { page, pageSize, path } = buildCreditDetailsPath(searchParams);
    const fallbackPaths = [
        path,
        `/users/points/detail?page=${page}&page_size=${pageSize}`,
        `/users/points/details?page=${page}&page_size=${pageSize}`,
        `/users/credits/detail?page=${page}&page_size=${pageSize}`,
        `/users/credits/details?page=${page}&page_size=${pageSize}`,
        `/points/detail?page=${page}&page_size=${pageSize}`,
        `/points/details?page=${page}&page_size=${pageSize}`,
        `/credits/detail?page=${page}&page_size=${pageSize}`,
        `/credits/details?page=${page}&page_size=${pageSize}`,
    ];
    let lastError: Error | null = null;
    for (const detailPath of fallbackPaths) {
        try {
            return normalizeListPayload(await requestBackendJson(request, detailPath), page, pageSize);
        } catch (error) {
            lastError = error instanceof Error ? error : new Error(String(error));
            if (!/404|not\s*found/i.test(lastError.message)) throw lastError;
        }
    }
    throw lastError || new Error("积分明细接口不可用");
}

function normalizeListPayload(payload: unknown, page: number, pageSize: number) {
    if (Array.isArray(payload)) return { items: payload.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object"), total: payload.length, page, pageSize, summary: null };
    if (!payload || typeof payload !== "object") return { items: [], total: 0, page, pageSize, summary: null };
    const record = payload as Record<string, unknown>;
    const itemsRaw = [record.items, record.records, record.list, record.data].find(Array.isArray);
    const items = (Array.isArray(itemsRaw) ? itemsRaw : []).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
    return {
        items,
        total: firstNumber(record, ["total", "count"]) || items.length,
        page: firstNumber(record, ["page", "current"]) || page,
        pageSize: firstNumber(record, ["page_size", "pageSize", "size"]) || pageSize,
        summary: record.summary && typeof record.summary === "object" ? record.summary : null,
    };
}

function sanitizeProduct(item: unknown) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const productCode = firstString(record, ["product_code", "productCode"]);
    const productName = firstString(record, ["product_name", "productName", "name"]);
    if (!productCode || !productName) return null;
    return {
        id: firstNumber(record, ["id"]),
        merchantId: firstString(record, ["merchant_id", "merchantId"]) || KIVO_CASHIER_MERCHANT_ID,
        productCode,
        productName,
        description: firstString(record, ["description"]),
        points: firstNumber(record, ["points"]),
        price: firstNumber(record, ["price"]),
        discountRate: firstNumber(record, ["discount_rate", "discountRate"]) || undefined,
        customAmount: record.custom_amount === true || record.customAmount === true,
        currency: firstString(record, ["currency"]) || "CNY",
        enabled: record.enabled !== false,
        sortOrder: firstNumber(record, ["sort_order", "sortOrder"]),
    };
}

async function getCashierInfo(request: NextRequest) {
    const payload = await requestCashierJson(request, `/api/v1/payment/cashier/info?merchant_id=${encodeURIComponent(KIVO_CASHIER_MERCHANT_ID)}`);
    const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const products = (Array.isArray(record.products) ? record.products : []).map(sanitizeProduct).filter(Boolean);
    const methods = record.methods && typeof record.methods === "object" ? (record.methods as Record<string, unknown>) : {};
    return {
        merchantId: KIVO_CASHIER_MERCHANT_ID,
        products,
        methods,
        globalMin: firstNumber(record, ["global_min", "globalMin"]),
        globalMax: firstNumber(record, ["global_max", "globalMax"]),
        balanceRechargeMultiplier: firstNumber(record, ["balance_recharge_multiplier", "balanceRechargeMultiplier"]) || 1,
        rechargeFeeRate: firstNumber(record, ["recharge_fee_rate", "rechargeFeeRate"]),
    };
}

function normalizeOrder(payload: unknown) {
    if (!payload || typeof payload !== "object") return null;
    const record = payload as Record<string, unknown>;
    const id = firstNumber(record, ["id", "order_id", "orderId"]);
    if (!id) return null;
    return {
        id,
        orderId: id,
        merchantOrderNo: firstString(record, ["merchant_order_no", "merchantOrderNo", "out_trade_no", "outTradeNo"]),
        outTradeNo: firstString(record, ["out_trade_no", "outTradeNo", "merchant_order_no", "merchantOrderNo"]),
        status: firstString(record, ["status"]) || "PENDING",
        amount: firstNumber(record, ["amount"]),
        payAmount: firstNumber(record, ["pay_amount", "payAmount"]),
        paymentType: firstString(record, ["payment_type", "paymentType"]),
        payUrl: firstString(record, ["pay_url", "payUrl", "url"]),
        qrCode: firstString(record, ["qr_code", "qrCode"]),
        expiresAt: firstString(record, ["expires_at", "expiresAt"]),
        createdAt: firstString(record, ["created_at", "createdAt"]),
        paidAt: firstString(record, ["paid_at", "paidAt"]),
        completedAt: firstString(record, ["completed_at", "completedAt"]),
    };
}

async function createOrder(request: NextRequest) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const productCode = String(body.productCode || body.product_code || "").trim();
    const paymentType = String(body.paymentType || body.payment_type || "").trim();
    const amount = Number(body.amount) || 0;
    if (!productCode) throw new Error("请选择充值商品");
    if (!paymentType) throw new Error("请选择支付方式");
    if (amount <= 0) throw new Error("商品金额无效");
    const orderBody = {
        amount,
        payment_type: paymentType,
        order_type: "balance",
        cashier_merchant_id: KIVO_CASHIER_MERCHANT_ID,
        cashier_product_code: productCode,
        merchant_id: KIVO_CASHIER_MERCHANT_ID,
        product_code: productCode,
        is_mobile: false,
    };
    const payload = await requestCashierJson(request, "/api/v1/payment/orders", { method: "POST", body: JSON.stringify(orderBody) });
    const order = normalizeOrder(payload);
    if (!order) throw new Error("支付接口没有返回完整订单信息");
    return order;
}

async function redeemCode(request: NextRequest) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const code = String(body.code || "").trim();
    if (!code) throw new Error("请输入兑换码");
    const { baseUrl, accessToken } = backendCredentials(request);
    const response = await fetch(`${baseUrl}/users/sub2api/redeem`, {
        method: "POST",
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
        cache: "no-store",
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) throw new Error(extractErrorMessage(payload, `${response.status} ${response.statusText}`.trim()));
    return unwrapEnvelope(payload) || { ok: true };
}

async function listOrders(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || searchParams.get("page_size")) || 10));
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (searchParams.get("status")) params.set("status", searchParams.get("status") || "");
    const payload = await requestCashierJson(request, `/api/v1/payment/orders/my?${params.toString()}`);
    const normalized = normalizeListPayload(payload, page, pageSize);
    return { ...normalized, items: normalized.items.map(normalizeOrder).filter(Boolean) };
}

async function getOrderStatus(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const orderId = Number(searchParams.get("orderId") || searchParams.get("id")) || 0;
    if (!orderId) throw new Error("订单 ID 无效");
    const order = normalizeOrder(await requestCashierJson(request, `/api/v1/payment/orders/${Math.trunc(orderId)}`));
    if (!order) throw new Error("订单状态接口返回格式不正确");
    return order;
}
