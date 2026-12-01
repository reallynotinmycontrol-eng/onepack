import { z } from "zod";

/**
 * Admin-editable settings stored in the Setting table.
 * Never hard-code VAT (rule 5.4): read it from here.
 */
export const settingSchemas = {
  "vat.rateBasisPoints": z.number().int().min(0).max(9_999),
  "vat.registered": z.boolean(),
  /** TODO(onepac): VAT number for invoices and the Impressum, once confirmed. */
  "vat.number": z.string().nullable(),
  "pricing.secondSideSurchargeRappen": z.number().int().min(0),
  "email.orderConfirmationIntro": z.string(),
  "email.shippedIntro": z.string(),
  "email.readyForPickupIntro": z.string(),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

export const settingDefaults: { [K in SettingKey]: SettingValue<K> } = {
  "vat.rateBasisPoints": 810,
  // TODO(onepac): confirm VAT registration. Prices are shown incl. VAT either way.
  "vat.registered": false,
  "vat.number": null,
  // TODO(onepac): confirm surcharge. The prototype used CHF 12.
  "pricing.secondSideSurchargeRappen": 1200,
  "email.orderConfirmationIntro": "Thanks for your order! We'll start printing your story soon.",
  "email.shippedIntro": "Good news: your order is on its way.",
  "email.readyForPickupIntro": "Your order is ready for pickup at Heinrichstrasse 75, 8005 Zürich.",
};

export function parseSetting<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  return settingSchemas[key].parse(value) as SettingValue<K>;
}
