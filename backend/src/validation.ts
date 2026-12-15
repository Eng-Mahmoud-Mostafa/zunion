import { z } from "zod";

/** "أخرى" opens party management in the UI; it must never be stored as a party value. */
export const OTHER_PARTY_NAME = "أخرى";
const isOtherParty = (value: string | null | undefined) => String(value ?? "").trim() === OTHER_PARTY_NAME;
const otherPartyMessage = "\"أخرى\" ليست طرفاً. اختر طرفاً من القائمة";

export const orderStatuses = [
  "NEW",
  "SENT_TO_WORKER",
  "WORKER_STARTED",
  "WORKER_DONE",
  "SENT_TO_FINISH",
  "FINISH_STARTED",
  "FINISH_DONE",
  "READY",
  "CUSTOMER_MESSAGED",
  "DELIVERED",
  "CANCELLED",
] as const;

/** Ready-made goods sold as they are: nothing to produce, finish or deliver later. */
export const READY_MADE_TYPE = "ساده";
export const workStages = ["new", "operation", "finishing", "completed", "cancelled"] as const;
export const paymentMethods = ["cash", "bank_transfer", "instapay", "wallet", "deferred", "other"] as const;
export const materialsStatuses = ["available", "unavailable"] as const;
export const productStatuses = ["active", "inactive"] as const;

function normalizeMaterialsStatus(value: unknown) {
  const raw = String(value ?? "").trim();
  if (raw === "available" || raw === "موجود" || raw === "متوفرة") return "available";
  if (raw === "unavailable" || raw === "غير موجود" || raw === "غير متوفرة") return "unavailable";
  return raw;
}

export const productSchema = z.object({
  productName: z.string().trim().min(1, "اسم المنتج مطلوب"),
  details: z.string().optional().default(""),
  logoPlacement: z.string().optional().default(""),
  defaultQuantity: z.coerce.number().int().min(1, "العدد يجب أن يكون 1 على الأقل").default(1),
  defaultPrice: z.coerce.number().min(0, "السعر لا يمكن أن يكون بالسالب").nullable().optional(),
  quality: z.string().optional().default(""),
  unit: z.string().trim().max(30).optional(),
  status: z.enum(productStatuses, { message: "حالة المنتج غير صحيحة" }).default("active"),
  productImage: z.string().optional().default(""),
  logoImage: z.string().optional().default(""),
}).transform((product) => ({
  ...product,
  defaultTotal: product.defaultPrice == null ? null : product.defaultQuantity * product.defaultPrice,
}));

export const orderSchema = z.object({
  id: z.string().uuid().optional(),
  source_party: z.string().default(""),
  source_party_id: z.string().uuid().nullish(),
  customer_name_snapshot: z.string().default(""),
  customer_code_snapshot: z.string().optional().default(""),
  phone_snapshot: z.string().optional().default(""),
  delivery_date: z.string().optional().nullable(),
  type: z.string().optional().default(""),
  productId: z.string().uuid().optional(),
  productName: z.string().optional().default(""),
  color: z.string().optional().default(""),
  // No default: a page loaded before this field existed must not erase a saved name.
  logoName: z.string().trim().max(200).optional(),
  paymentMethod: z.enum(paymentMethods).default("cash"),
  customPaymentMethod: z.string().optional().default(""),
  materialsStatus: z.preprocess(normalizeMaterialsStatus, z.enum(materialsStatuses).default("available").optional()),
  machineName: z.string().default(""),
  worker_name: z.string().optional().default(""),
  operationMethods: z.array(z.string().trim()).default(["not_started"]),
  quantity: z.coerce.number().default(0),
  price: z.coerce.number().min(0).default(0),
  paid: z.coerce.number().min(0).default(0),
  old_account: z.coerce.number().default(0),
  status: z.enum(orderStatuses).default("NEW"),
  workStage: z.enum(workStages).default("new"),
  notes: z.string().optional().default(""),
  message_text: z.string().optional().default(""),
  quality_notes: z.string().optional().default(""),
  damaged_pieces: z.coerce.number().int().min(0).default(0),
  production_notes: z.string().optional().default(""),
  finishing_notes: z.string().optional().default(""),
  details: z.string().optional().default(""),
  draft: z.boolean().optional().default(false),
  operation_attachments: z.array(z.object({
    method: z.string().default(""),
    stitches: z.number().int().positive().max(10000000).optional(),
    stitchesRead: z.boolean().optional(),
    workOrder: z.boolean().optional().default(false),
    logo: z.boolean().optional().default(false),
    workOrderUrl: z.string().optional().default(""),
    logoUrl: z.string().optional().default(""),
  })).optional().default([]),
}).superRefine((order, ctx) => {
  if (isOtherParty(order.source_party)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["source_party"], message: otherPartyMessage });
  }
  const isDraft = order.draft === true;
  if (isDraft) {
    order.quantity = Math.max(0, Math.abs(order.quantity));
    return;
  }
  if (!order.source_party.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["source_party"], message: "الطرف مطلوب" });
  }
  if (!order.type.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["type"], message: "نوع الأوردر مطلوب" });
  }
  if (!order.customer_name_snapshot.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["customer_name_snapshot"], message: "اسم العميل مطلوب" });
  }
  if (order.quantity < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["quantity"], message: "العدد يجب أن يكون 1 على الأقل" });
  }
  if (order.type.trim() === READY_MADE_TYPE) {
    // It goes straight to the archive, and its price is what the client account shows.
    if (!(order.price > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["price"], message: "السعر مطلوب" });
    }
    order.status = "DELIVERED";
    order.workStage = "completed";
    order.delivery_date ||= new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  } else {
    if (!order.materialsStatus) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["materialsStatus"], message: "يجب تحديد حالة الخامات" });
    }
    if (!order.operationMethods.length || order.operationMethods.some((m) => !m.trim())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["operationMethods"], message: "يجب إضافة طريقة تشغيل واحدة على الأقل" });
    }
  }
  const total = order.quantity * order.price;
  if (order.paid > total) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["paid"], message: "المدفوع لا يمكن أن يكون أكبر من الإجمالي" });
  }
  if (order.paymentMethod === "other" && !order.customPaymentMethod.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["customPaymentMethod"], message: "اكتب طريقة الدفع" });
  }
});

export const attendanceImportSchema = z.object({
  rows: z.array(z.object({
    code: z.string().optional().default(""),
    name: z.string().optional().default(""),
    datetime: z.string().optional().default(""),
    movement: z.string().optional().default(""),
    adjusted: z.string().optional().default(""),
    exception: z.string().optional().default(""),
  })).max(50000),
});

export const payMethodSchema = z.enum(["hourly", "daily", "monthly"]);
export const attendancePaySchema = z.object({
  payMethod: payMethodSchema,
  payRate: z.coerce.number().min(0).max(10_000_000),
});
export const attendanceEmployeeCreateSchema = attendancePaySchema.extend({
  name: z.string().trim().min(1).max(200),
  code: z.string().trim().max(50).optional().default(""),
});

export const statusSchema = z.object({
  status: z.enum(orderStatuses),
  workStage: z.enum(workStages).optional(),
  production_notes: z.string().optional(),
  finishing_notes: z.string().optional(),
  damaged_pieces: z.coerce.number().int().min(0).optional(),
});

export const machineSchema = z.object({
  machine_name: z.string().default(""),
});

export const workerSchema = z.object({
  worker_name: z.string().max(200).default(""),
});

export const machineCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  position: z.number().int().min(1).max(10000).optional(),
  active: z.boolean().optional(),
});

export const machineUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  position: z.number().int().min(1).max(10000).optional(),
  active: z.boolean().optional(),
});

export const partyCreateSchema = z.object({
  name: z.string().trim().min(1).max(120).refine((name) => !isOtherParty(name), otherPartyMessage),
});

export const partyUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).refine((name) => !isOtherParty(name), otherPartyMessage).optional(),
  active: z.boolean().optional(),
});

export const workerCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  department: z.string().trim().max(40).default(""),
  payment_method: z.enum(["hourly", "daily", "monthly"]).nullable().default(null),
  card_id: z.string().trim().max(60).default(""),
  phone: z.string().trim().max(60).default(""),
});

export const workerUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  department: z.string().trim().max(40).optional(),
  payment_method: z.enum(["hourly", "daily", "monthly"]).nullable().optional(),
  card_id: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(60).optional(),
  active: z.boolean().optional(),
});

export const staffSchema = z.object({
  worker_names: z.array(z.string().max(200)).default([]),
  supervisor_names: z.array(z.string().max(200)).default([]),
});

export const problemSchema = z.object({
  production_notes: z.string().max(2000).default(""),
});

export const sewingSchema = z.object({
  sewing_worker: z.string().max(200).optional(),
  production_notes: z.string().max(2000).optional(),
  sewing_status: z.enum(["", "done"]).optional(),
});

export const printingSchema = z.object({
  printing_worker: z.string().max(200).optional(),
  production_notes: z.string().max(2000).optional(),
  printing_status: z.enum(["", "done"]).optional(),
});

export const finishingSchema = z.object({
  finishing_worker: z.string().max(200).optional(),
  finishing_notes: z.string().max(2000).optional(),
  finishing_status: z.enum(["", "done"]).optional(),
  work_stage: z.enum(["finishing", "completed"]).optional(),
  status: z.enum(["SENT_TO_FINISH", "FINISH_DONE", "READY"]).optional(),
});

export const customerSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().default(""),
  // Optional to match the add-customer form, which only requires a name; an
  // empty phone is stored as "" (the column is NOT NULL, not non-empty).
  phone: z.string().optional().default(""),
  email: z.string().trim().toLowerCase().email().or(z.literal("")).optional().default(""),
  address: z.string().trim().optional().default(""),
  source_party: z.string().optional().default("").refine((name) => !isOtherParty(name), otherPartyMessage),
  source_party_id: z.string().uuid().nullish(),
  old_balance: z.coerce.number().default(0),
  notes: z.string().optional().default(""),
});

export const MACHINE_NAMES = [
  "تاجيما 2015",
  "تاجيما 2007",
  "الجلوبال",
  "swf",
  "تاجيما 2005",
  "فيا الي جوا",
  "فيا الي برا",
] as const;

export const machineNameSchema = z.string().trim().min(1).max(120);

export const machineAssignmentSchema = z.object({
  order_id: z.string().min(1),
  machine_name: machineNameSchema,
  position: z.number().int().min(1).max(10000).optional(),
});

export const machineMoveSchema = z.object({
  machine_name: machineNameSchema,
});

export const machineReorderSchema = z.object({
  machine_name: machineNameSchema,
  ids: z.array(z.string().min(1)).max(500),
});

export const customerTransactionSchema = z
  .object({
    account_id: z.string().uuid(),
    customer_id: z.string().uuid(),
    txn_date: z.string().min(1, "التاريخ مطلوب"),
    entry_type: z.enum(["charge", "payment"]),
    order_id: z.string().uuid().optional().nullable(),
    description: z.string().trim().max(2000).default(""),
    logo: z.string().trim().max(500).default(""),
    quantity: z.coerce.number().min(0).default(0),
    price: z.coerce.number().min(0).default(0),
    debit: z.coerce.number().min(0).default(0),
    credit: z.coerce.number().min(0).default(0),
    client_key: z.string().trim().min(1, "معرّف العملية مطلوب"),
  })
  .superRefine((txn, ctx) => {
    if (txn.entry_type === "charge") {
      // The order number is an optional refinement, not a precondition: work can
      // be posted without one. When it is omitted the row simply carries no
      // order, and the per-order unique index does not apply.
      if (txn.quantity < 1) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["quantity"], message: "العدد يجب أن يكون 1 على الأقل" });
      }
      if (txn.price <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["price"], message: "السعر مطلوب" });
      }
      txn.debit = Math.round(txn.quantity * txn.price * 100) / 100;
      txn.credit = 0;
    } else {
      if (txn.credit <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["credit"], message: "مبلغ الدفعة مطلوب" });
      }
      txn.debit = 0;
    }
  });

export const customerTransactionUpdateSchema = z.object({
  customer_id: z.string().uuid(),
  txn_date: z.string().trim().min(1, "التاريخ مطلوب").optional(),
  description: z.string().trim().max(2000).optional(),
  logo: z.string().trim().max(500).optional(),
  quantity: z.coerce.number().min(0).optional(),
  price: z.coerce.number().min(0).optional(),
  credit: z.coerce.number().min(0).optional(),
});
