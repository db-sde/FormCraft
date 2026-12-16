import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { simulatePayment } from "@/domains/payments/flow";
import { apiError } from "../../responses/shared";
import { readPaymentRequest } from "../shared";

const Body = z.object({
  responseId: z.string().uuid(),
  coupon: z.string().max(60).optional().nullable(),
  outcome: z.enum(["paid", "failed"]),
});

/**
 * "Pay (simulated)" and "Fail (simulated)" (P3 spec 55): only for a test
 * response, and only when the workspace has no test keys. The server
 * reads both from its own records; nothing is charged.
 */
export async function POST(request: NextRequest) {
  const read = await readPaymentRequest(request, Body, "pay-simulate");
  if (!read.ok) return read.response;
  const result = await simulatePayment(
    createAdminClient(),
    read.data.responseId,
    read.data.outcome,
    read.data.coupon,
  );
  if (!result.ok) return apiError("not_payable", result.message, 422);
  return NextResponse.json({ status: result.status });
}
