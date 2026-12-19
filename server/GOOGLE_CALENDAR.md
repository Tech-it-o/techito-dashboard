# เชื่อม Muki กับ Google Calendar

ซิงก์สองทางกับ**ปฏิทินหลัก**ของบัญชี Google

- งานทุกชิ้นใน Muki ขึ้นไปเป็นนัดบน Google
  - งานวิชามีป้ายนำหน้า เช่น `[C++ Quiz] Quiz 1`
  - งานที่เสร็จแล้วยังอยู่ โดยมี `✓` นำหน้า
- นัดในปฏิทินหลัก ตั้งแต่ 60 วันที่แล้วถึงประมาณ 1 ปีข้างหน้า เข้ามาเป็นงานใน Muki
- แก้หรือลบฝั่งไหน อีกฝั่งตามภายในประมาณ 1 นาที ถ้าแก้งานเดียวกันพร้อมกันทั้งสองฝั่ง ฝั่ง Muki ชนะ
- นัดที่ลบจากฝั่ง Muki จะไปอยู่ในถังขยะของ Google Calendar กู้คืนได้ประมาณ 30 วัน

ต้องตั้งค่าครั้งเดียวด้านล่าง ใช้เวลาประมาณ 10 นาที

## 1. สร้างโปรเจกต์และเปิด Calendar API

1. เข้า <https://console.cloud.google.com/> ด้วยบัญชี Google ที่จะซิงก์
2. เลือกโปรเจกต์ด้านบนซ้าย → **New project** → ตั้งชื่อ เช่น `Muki` → **Create**
3. เมนู **APIs & Services → Library** → ค้นหา **Google Calendar API** → **Enable**

## 2. ตั้งหน้าขอสิทธิ์ (OAuth consent screen)

1. เมนู **APIs & Services → OAuth consent screen** หรือ **Google Auth Platform** → **Get started**
2. ช่อง **App name** ใส่ `Muki` และ **User support email** ใส่อีเมลตัวเอง
3. ช่อง **Audience** เลือก **External**
4. ใส่อีเมลติดต่อ → ยอมรับนโยบาย → **Create**
5. ไปที่ **Audience** → กด **Publish app** → ยืนยัน
   - ถ้าไม่ publish (ค้างไว้เป็น Testing) Google จะให้สิทธิ์อยู่ได้แค่ 7 วัน แล้วต้องล็อกอินใหม่ทุกสัปดาห์
   - แอปนี้ใช้คนเดียว ไม่ต้องส่ง Google ตรวจ

## 3. สร้าง OAuth client แล้วดาวน์โหลดไฟล์

1. เมนู **Clients** หรือ **Credentials → Create credentials → OAuth client ID**
2. ช่อง **Application type** เลือก **Desktop app** → ตั้งชื่อ `Muki` → **Create**
3. กด **Download JSON**
4. ย้ายไฟล์ไปไว้ที่ `voice-planner/server/data/google-client.json` ชื่อไฟล์ต้องตรงนี้

ไฟล์นี้กับสิทธิ์ที่ได้ตอนล็อกอินอยู่ในโฟลเดอร์ `data/` ซึ่งไม่ขึ้น git และอย่าส่งไฟล์นี้ให้ใคร

## 4. ล็อกอิน

```bash
npm run gcal-login
```

เบราว์เซอร์จะเปิดหน้าล็อกอิน Google ให้ทำตามนี้:

1. เลือกบัญชี
2. ถ้าขึ้นว่า "Google hasn't verified this app" ให้กด **Advanced → Go to Muki (unsafe)** ขึ้นแบบนี้เพราะเป็นแอปที่สร้างเอง
3. กด **Continue** เพื่อให้สิทธิ์จัดการนัดในปฏิทิน

เสร็จแล้วรีสตาร์ท `npm run ai` (ถ้าเปิดอยู่แล้วไม่ต้องก็ได้ เซิร์ฟเวอร์จะเห็นเองภายในไม่กี่วินาที)

**ซิงก์ครั้งแรก:** งานทั้งหมดใน Muki จะถูกสร้างเป็นนัดในปฏิทินหลัก และนัดใน Google จะเข้ามาใน Muki ดูสถานะได้ที่หน้า **ตั้งค่า → Google Calendar**

## เลิกเชื่อม

```bash
npm run gcal-disconnect
```

คำสั่งนี้ทำ 2 อย่าง:
- ลบนัดทุกอันที่ Muki สร้างใน Google แต่ไม่แตะนัดที่สร้างใน Google เอง
- ลบสิทธิ์ที่เก็บไว้

งานใน Muki ยังอยู่ครบ

ถ้าอยากหยุดซิงก์ชั่วคราวโดยไม่ลบอะไร ให้รัน `npm run ai` ด้วย `GCAL_SYNC=0`

## หมายเหตุ

- **นัดที่เกิดซ้ำ** เช่น ทุกวันจันทร์ เข้ามาใน Muki เป็นงานแยกวันละชิ้น แก้หรือลบใน Muki จะมีผลเฉพาะวันนั้น
- **ไม่ดึงเข้ามา:** นัดประเภทลางาน เวลาโฟกัส และสถานที่ทำงาน
- **นัดที่คนอื่นเชิญ** ถ้าแก้ชื่อใน Muki อาจไม่มีผลบน Google เพราะเจ้าของนัดเป็นคนอื่น
- **เวลาจบ:** งานที่มีเวลาเริ่มแต่ไม่มีเวลาจบ จะเป็นนัดยาว 1 ชั่วโมงบน Google ส่วนใน Muki ยังไม่มีเวลาจบเหมือนเดิม
- **สี:** สีที่ตั้งให้งานหรือสีของวิชาจะกลายเป็นสีของนัดบน Google และเปลี่ยนสีนัดใน Google ก็มีผลกลับมาที่ Muki ด้วย

ทดสอบตัวซิงก์กับปฏิทินปลอม ไม่แตะ Google จริง: `cd server && uv run --python 3.12 python test_gcal.py`

## ทางเลือก: Service Account (ไม่ต้องล็อกอิน ไม่หมดอายุ)

ใช้แทนข้อ 2–4 เมื่อกด Publish app ไม่ได้ หรือไม่อยากล็อกอินใหม่ทุก 7 วัน เหมาะกับเซิร์ฟเวอร์ (ดู `deploy/README.md`)

1. Google Cloud Console (โปรเจกต์เดิมที่เปิด Calendar API แล้ว) → **IAM & Admin → Service Accounts** → **Create service account** → ตั้งชื่อ เช่น `muki-calendar` → ข้ามขั้น Permissions → **Done**
2. กดเข้าไปที่ Service Account → แท็บ **Keys** → **Add key → Create new key → JSON** ไฟล์จะดาวน์โหลดมา
3. ย้ายไฟล์ไปไว้ที่ `server/data/google-service-account.json` (บนเซิร์ฟเวอร์: `deploy/data/google-service-account.json`) ไฟล์นี้เป็นความลับ ใครได้ไปแก้ปฏิทินคุณได้
4. Google Calendar → ⚙️ Settings → เลือกปฏิทินหลัก → **Share with specific people or groups** → ใส่อีเมลของ Service Account (ลงท้าย `.iam.gserviceaccount.com`) สิทธิ์ **Make changes to events**
5. ในหน้าเดียวกัน ส่วน **Integrate calendar** คัดลอก **Calendar ID** (ปกติคืออีเมล Gmail) ไปใส่ใน `.env`:

   ```
   GCAL_CALENDAR_ID=<Calendar ID>
   ```

6. รีสตาร์ตเซิร์ฟเวอร์ ถ้ามีไฟล์ Service Account ระบบใช้ไฟล์นี้แทน `google-token.json`

นัดที่ Muki สร้างจะแสดงผู้สร้างเป็น Service Account แต่ยังอยู่ในปฏิทินของคุณ
