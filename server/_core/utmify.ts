import { ENV } from "./env";

/**
 * Envio de vendas para a Utmify.
 * Documentação oficial: https://docs.utmify.com.br/envio-de-vendas
 */

const ENDPOINT = "https://api.utmify.com.br/api-credentials/orders";

type UtmifyStatus = "waiting_payment" | "paid" | "refused" | "refunded" | "chargedback";
type UtmifyPaymentMethod = "credit_card" | "boleto" | "pix" | "paypal" | "free_price";

// Status do Mercado Pago -> status da Utmify
const STATUS_MAP: Record<string, UtmifyStatus> = {
  approved: "paid",
  pending: "waiting_payment",
  in_process: "waiting_payment",
  in_mediation: "waiting_payment",
  authorized: "waiting_payment",
  rejected: "refused",
  cancelled: "refused",
  refunded: "refunded",
  charged_back: "chargedback",
};

export type UtmifyInput = {
  order: {
    orderNumber: string;
    createdAt: Date;
    totalAmount: string | number;
    tracking: Record<string, string> | null;
  };
  items: { productId: number; name: string; quantity: number; price: string | number }[];
  customer: { name: string | null; email: string | null; phone: string | null };
  payment: {
    status?: string;
    paymentTypeId?: string;
    paymentMethodId?: string;
    feeDetails: { amount: number }[];
    dateApproved: string | null;
    dateLastUpdated: string | null;
    payerDocument: string | null;
  };
};

// "YYYY-MM-DD HH:MM:SS" em UTC
function formatUtc(date: Date | string | null | undefined): string | null {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace("T", " ").slice(0, 19);
}

function toCents(value: string | number) {
  return Math.round(Number(value) * 100);
}

function mapPaymentMethod(typeId?: string, methodId?: string): UtmifyPaymentMethod {
  if (methodId === "pix") return "pix";
  if (typeId === "ticket" || typeId === "atm") return "boleto";
  return "credit_card";
}

/** Monta o corpo da requisição. Devolve null se o status não deve ser enviado. */
export function buildUtmifyPayload(input: UtmifyInput) {
  const status = input.payment.status ? STATUS_MAP[input.payment.status] : undefined;
  if (!status) return null;

  const tracking = input.order.tracking ?? {};
  const totalPriceInCents = toCents(input.order.totalAmount);
  const wasPaid = status === "paid" || status === "refunded" || status === "chargedback";
  const gatewayFeeInCents = wasPaid
    ? Math.round(input.payment.feeDetails.reduce((sum, f) => sum + f.amount, 0) * 100)
    : 0;

  const phoneDigits = (input.customer.phone ?? "").replace(/\D/g, "");

  return {
    orderId: input.order.orderNumber,
    platform: "EssenceGlow",
    paymentMethod: mapPaymentMethod(input.payment.paymentTypeId, input.payment.paymentMethodId),
    status,
    createdAt: formatUtc(input.order.createdAt),
    approvedDate: wasPaid ? formatUtc(input.payment.dateApproved) : null,
    refundedAt: status === "refunded" ? formatUtc(input.payment.dateLastUpdated) : null,
    customer: {
      name: input.customer.name || "Cliente",
      email: input.customer.email || "nao-informado@essenceglow.shop",
      phone: phoneDigits || null,
      document: input.payment.payerDocument,
      country: "BR",
      ...(tracking._ip ? { ip: tracking._ip } : {}),
    },
    products: input.items.map((item) => ({
      id: String(item.productId),
      name: item.name,
      planId: null,
      planName: null,
      quantity: item.quantity,
      priceInCents: toCents(item.price),
    })),
    trackingParameters: {
      src: tracking.src ?? null,
      sck: tracking.sck ?? null,
      utm_source: tracking.utm_source ?? null,
      utm_campaign: tracking.utm_campaign ?? null,
      utm_medium: tracking.utm_medium ?? null,
      utm_content: tracking.utm_content ?? null,
      utm_term: tracking.utm_term ?? null,
    },
    commission: {
      totalPriceInCents,
      gatewayFeeInCents,
      userCommissionInCents: Math.max(totalPriceInCents - gatewayFeeInCents, 1),
    },
    isTest: false,
  };
}

/** Envia (ou atualiza) um pedido na Utmify. Nunca lança erro: falhas só vão para o log. */
export async function sendOrderToUtmify(input: UtmifyInput): Promise<void> {
  if (!ENV.utmifyApiToken) return; // integração desligada

  try {
    const payload = buildUtmifyPayload(input);
    if (!payload) return;

    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-token": ENV.utmifyApiToken },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error("[Utmify] Resposta de erro:", res.status, await res.text().catch(() => ""));
    }
  } catch (error) {
    console.error("[Utmify] Falha ao enviar pedido:", error);
  }
}
