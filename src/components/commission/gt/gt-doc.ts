/* สร้างข้อมูลใบเสนอราคา (PO ค่าทำแบบ) จากข้อมูลงาน */
import type { QData } from "@/components/commission/gt/gt-quotation";
export interface QIn {
  no?: string; date: string; shopName: string; tel: string; email: string; customerName: string; subdistrict: string; district: string; province: string; projectName: string;
  tilePath: string[]; svcProduct?: string | null; svcLump?: string | null; svcLumpSub?: string | null; svcSolution?: string | null; solar?: string | null; heat?: string | null; fascia?: string | null;
  credit: boolean; fee: number; discountNote?: string; approvedBy?: string; approvedAt?: string;
}
export function quoteData(p: QIn): QData {
  return {
    no: p.no, date: p.date, shopName: p.shopName, tel: p.tel, email: p.email, customer: p.customerName,
    place: [p.subdistrict && `ต./แขวง ${p.subdistrict}`, p.district && `อ./เขต ${p.district}`, p.province && `จ.${p.province}`].filter(Boolean).join(" "),
    project: p.projectName, tile: p.tilePath.join(" › "),
    lines: [p.svcProduct, p.svcLump, p.svcLumpSub, p.svcSolution, p.solar && `Solar Cell: ${p.solar}`, p.heat && `วัสดุกันความร้อน: ${p.heat}`, p.fascia && `ไม้เชิงชาย: ${p.fascia}`].filter(Boolean) as string[],
    credit: p.credit, discountNote: p.discountNote, fee: p.fee, approvedBy: p.approvedBy, approvedAt: p.approvedAt,
  };
}
export const codeNote = (c: { code: string | null; system?: boolean; org?: string; decidedBy?: string | null } | null | undefined) =>
  c?.code ? `โค้ด ${c.code} (${c.system ? "ออกให้ร้านใหม่โดยระบบ" : `ขอโดย ${c.org ?? "-"} · อนุมัติโดย ${c.decidedBy ?? "-"}`})` : undefined;