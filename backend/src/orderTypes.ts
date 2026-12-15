/** Which production queue an order type goes to. One rule for the server and the browser. */
export const EMBROIDERY_TYPES = ["تطريز", "منتج و تطريز", "تطريز فقط"] as const;
export const PRINTING_TYPES = ["طباعه", "طباعة", "منتج و طباعه", "طباعه فقط"] as const;
export const SEWING_TYPES = ["خياطه", "خياطة"] as const;

/** Types offered in the new-order form, in display order. */
export const ORDER_TYPE_OPTIONS = ["تطريز", "منتج و تطريز", "تطريز فقط", "طباعه", "منتج و طباعه", "طباعه فقط", "خياطه", "ساده"] as const;

const norm = (type: unknown) => String(type ?? "").trim();
export const isEmbroideryType = (type: unknown) => (EMBROIDERY_TYPES as readonly string[]).includes(norm(type));
export const isPrintingType = (type: unknown) => (PRINTING_TYPES as readonly string[]).includes(norm(type));
/** Sewing goes to the sewing factory only. It is never charged to the customer's account. */
export const isSewingType = (type: unknown) => (SEWING_TYPES as readonly string[]).includes(norm(type));

/** A SQL string list for trusted constants only, e.g. `'تطريز','منتج و تطريز'`. */
export const sqlTypeList = (types: readonly string[]) => types.map((type) => `'${type.replace(/'/g, "''")}'`).join(",");
