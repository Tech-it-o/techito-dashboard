/** คำลงท้ายของ Muki: แทนคำสุภาพท้ายประโยค (ค่ะ/คะ/ครับ/คับ) ด้วย "เมี้ยว"
 *  ใช้กับข้อความที่ Muki พูด รวมถึงคำตอบจาก AI ที่อาจยังลงท้ายแบบเดิม */
export const MEOW = 'เมี้ยว';

// ต้องเป็นคำลงท้ายจริง: ตามด้วยช่องว่าง เครื่องหมายวรรคตอน หรือจบข้อความ จะได้ไม่ไปแก้คำอย่าง "คะแนน"
const ENDING = /(นะ)?(?:ค่ะ|คะ|ครับ|คับ)(?=$|[\s!?.,~…)"'”’\]])/g;

// ตัวสะกดแบบเก่า (ไม้ตรี) ที่ AI อาจยังใช้ถ้าเซิร์ฟเวอร์รันด้วย prompt เดิม
const OLD_SPELLING = /เมี๊ยว/g;

export function meowify(text: string): string {
  return text
    .replace(OLD_SPELLING, MEOW)
    .replace(ENDING, (_m, na: string | undefined) => (na ? 'นะ' : '') + MEOW)
    .replace(new RegExp(`${MEOW}(\\s*${MEOW})+`, 'g'), MEOW);
}
