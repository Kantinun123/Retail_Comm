/* แบบประเมินความพึงพอใจบริการ (สร้างในแอป) — ค่าคงที่ที่ใช้ร่วม client / server */
export const SURVEY_TITLE = "แบบประเมินความพึงพอใจบริการ";
/** คำถามคงตามฟอร์ม Google เดิมทุกข้อ (เทียบข้อมูลเก่าได้) */
export const PURPOSES = ["ซื้อสินค้าอย่างเดียว", "ซื้อสินค้าพร้อมติดตั้ง", "ออกแบบ", "ถอดแบบประมาณการ", "สอบถามข้อมูล"] as const;
export const PRODUCTS = ["หลังคา (Roof)", "ฝ้า (Ceiling)", "ผนัง (Wall)", "ภูมิทัศน์ภายนอก (Landscape)"] as const;
export const RATING_QS = [
  { key: "welcome", text: "พนักงานขาย ต้อนรับดูแลอย่างสุภาพ เอาใจใส่ และพร้อมให้บริการ" },
  { key: "recommend", text: "พนักงานขาย แนะนำสินค้า/บริการ ได้ตรงตามความต้องการ และงบประมาณของท่าน" },
  { key: "inform", text: "พนักงานขาย แจ้งระยะเวลา, ขั้นตอน และสิ่งที่ท่านต้องดำเนินการอย่างชัดเจน" },
  { key: "ontime", text: "ท่านได้รับบริการภายใน ระยะเวลา ที่แจ้งไว้" },
] as const;
export type RatingKey = (typeof RATING_QS)[number]["key"];
export const ESTIMATE_Q = "ระยะเวลา ถอดแบบ/ประมาณการ มีความเหมาะสม และช่วยให้ท่านตัดสินใจได้ง่ายขึ้น";
export const OVERALL_Q = "ความพึงพอใจโดยรวมในการใช้บริการ";
export const REFER_Q = "หากมีโอกาสจะแนะนำบุคคลอื่นใช้บริการต่อ";
export const CONSENT_TEXT = "ข้าพเจ้ายินยอมให้ร้านและ SCG ใช้ชื่อและเบอร์โทรเพื่อติดต่อกลับเรื่องการให้บริการนี้เท่านั้น";

/** คะแนน 1-5 ของฟอร์มใหม่ -> สเกล 10 (ข้อมูลเดิมใน cust_sat_lines ทั้งหมดเป็นสเกล 10 ; เกณฑ์ "ต่ำ" = ต่ำกว่า 7 -> 1-3 ดาวถือว่าต่ำ) */
export const to10 = (n: number) => n * 2;

/** โลโก้ตามโมเดลร้าน : SCG Home = HSE + SCG Home คู่กัน ; Housing Expert (และ GT) = HSE อย่างเดียว */
export const BRAND_LOGOS = { hse: "/brand/hse-logo.jpg", scgHome: "/brand/scg-home-logo.jpg" } as const;
export function logosFor(model: string | null | undefined): { src: string; alt: string }[] {
  const hse = { src: BRAND_LOGOS.hse, alt: "Housing Expert by SCG" };
  if (model === "SCG Home") return [hse, { src: BRAND_LOGOS.scgHome, alt: "SCG Home" }];
  return [hse];
}

/** โค้ดลิงก์: ตัวพิมพ์ใหญ่ + เลข ตัดตัวที่สับสน (0 O 1 I L) */
export const TOKEN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TOKEN_LEN = 7;
export const TOKEN_RE = /^[A-HJKMNP-Z2-9]{6,10}$/;
export const SURVEY_PATH = "/r/";
export type SurveySource = "qr" | "line" | "job" | "other";
export const SURVEY_SOURCES: SurveySource[] = ["qr", "line", "job", "other"];

export interface SurveyAnswers {
  purposes: string[]; products: string[];
  r: Record<RatingKey, number>;
  usedEstimate: boolean; est: number;
  overall: number; refer: number;
  impress: string; improve: string;
  contactOk: boolean; name: string; phone: string; consent: boolean;
}
export const surveyLink = (base: string, token: string, opts?: { src?: SurveySource; job?: string }) => {
  const q = new URLSearchParams();
  if (opts?.src) q.set("s", opts.src);
  if (opts?.job) q.set("j", opts.job);
  const s = q.toString();
  return `${base.replace(/\/$/, "")}${SURVEY_PATH}${token}${s ? `?${s}` : ""}`;
};
