# SPACEBAR — ระบบจองห้องประชุม (เดโม)

เว็บแอปจองห้องประชุมสำหรับร้าน SPACEBAR สร้างจาก requirement ของ Hackathon #1 (สัมภาษณ์พี่แนน)
ใช้ Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 — **ไม่มี backend**: ข้อมูลเดโมอยู่ใน `localStorage`
กติกาธุรกิจชุดเดียวกับฐานข้อมูลใน Hackathon #2 (PostgreSQL) เพื่อให้ย้ายไปต่อ API จริงได้ตรง ๆ

เว็บจริง (Google Cloud Run): https://spacebar-115538151772.us-central1.run.app

สำรอง (Vercel): https://spacebar-booking.vercel.app

## รันโปรเจกต์

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit test (Vitest) ของกติกาและ workflow
npm run build && npm start -- -p 3100
BASE_URL=http://localhost:3100 npm run e2e   # ทุกชุดในเบราว์เซอร์ + axe (desktop 1280×800, mobile 390×844)
```

วิธีขึ้น Google Cloud Run และ CI/CD: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

## หน้าจอ

| เส้นทาง | ผู้ใช้ | ทำอะไรได้ |
|---|---|---|
| `/` | ลูกค้า | เลือกวัน/ระยะเวลา → ดูห้องว่าง → เลือกเวลา → ดูราคา/มัดจำ/เงื่อนไข → ส่งคำขอ → เห็นสถานะ; โหมด "ระบุเวลาเอง" แสดงกติกาที่ผิดทุกข้อแบบเรียลไทม์ |
| `/bookings`, `/bookings/[id]` | ลูกค้า | ติดตามสถานะ, นับถอยหลัง 30 นาที + แนบสลิป, ยกเลิก/เลื่อน (ฟรีถึง 4 ชม.), ยืนยันมาตามนัด, ข้อความ LINE จำลอง |
| `/staff` | พนักงาน / เจ้าของ | งานที่ต้องจัดการ, ตารางห้อง (grid บน desktop / list บนมือถือ), อนุมัติ, ตรวจสลิป, เช็กอิน, no-show, ยกเลิก, ยกเว้นการริบมัดจำ (เจ้าของ) |

แผง "แผงเดโม" ใต้ header: สลับผู้ใช้ (ลูกค้าทั่วไป/สมาชิก/องค์กร/ลูกค้าที่โดน flag), สลับบทบาทพนักงาน/เจ้าของ, เลื่อนเวลาในระบบ (+30 นาที/+1 ชม.) เพื่อลอง no-show หรือสลิปหมดเวลา, รีเซ็ตข้อมูล

## กติกา → โค้ด

| กติกา (Hackathon #1) | ที่บังคับใช้ |
|---|---|
| เปิดจันทร์–เสาร์ 08:00–20:00, ปิดอาทิตย์ | `validateRequest` → `CLOSED_DAY`, `OUTSIDE_HOURS`, `CROSS_DAY` |
| รอบ 30 นาที, 1–4 ชม. (องค์กรเกิน 4 ชม. ต้องเจ้าของอนุมัติ) | `BAD_SLOT`, `TOO_SHORT`, `TOO_LONG`, `needsOwnerApproval` |
| จองล่วงหน้า ≥ 1 ชม. และ ≤ 30 วัน | `LEAD_TIME`, `TOO_FAR` |
| ห้ามทับ + เว้น 30 นาทีทำความสะอาด | `OVERLAP`, `BUFFER_CLASH` |
| มัดจำ 30% (สมาชิกยกเว้น), ส่งสลิปใน 30 นาที | `quote`, `createBooking`, `sweepExpired` |
| ยกเลิก/เลื่อนฟรีถึง 4 ชม., หลังจากนั้นริบมัดจำ | `cancelOutcome`, `canReschedule` |
| เตือนใน LINE 1 ชม. ก่อนเริ่ม ให้ลูกค้ายืนยันว่าจะมา | `sendReminders`, `canCustomerConfirm` |
| no-show หลังเลยเวลา 30 นาที, ครบ 2 ครั้งใน 90 วัน ต้องตรวจก่อน | `canMarkNoShow`, `isFlagged` |

โค้ด: `src/lib` (logic ล้วน ไม่แตะ React) · `src/store` (state + localStorage) · `src/components` (UI แยกตามบทบาท) · `src/app` (routes)

## ข้อสมมติ / ยังรอเจ้าของร้านยืนยัน

- **ราคา 300฿/ชม. เป็นค่าตัวอย่าง** (ใน requirement ยังไม่ได้กำหนด) — แก้ที่ `RULES.pricePerHour` และข้อความ "รอเจ้าของร้านยืนยัน" แสดงใน UI
- **เช็กอินได้ตั้งแต่ 60 นาทีก่อนเวลาเริ่ม เป็นข้อสมมติ** (requirement ไม่ได้ระบุ) — แก้ที่ `RULES.checkInOpensMinutes`
- ไม่ระบุความจุห้อง/ระดับสมาชิก/กติกาองค์กรเพิ่ม เพราะยังไม่มีใน requirement
- ไม่มีระบบล็อกอิน: การสลับผู้ใช้/บทบาทในแผงเดโมเป็นการจำลอง ไม่ใช่การควบคุมสิทธิ์จริง
- e2e ต้องมี Playwright: `npm i --no-save playwright && npx playwright install chromium`
- การชำระเงิน, QR PromptPay, LINE OA เป็นการจำลอง ไม่มีการเรียกระบบจริง (ข้อความเตือนสร้างขึ้นตอนที่มีคนเปิดเว็บอยู่ และแสดงในหน้ารายละเอียดการจอง)
- เวลาทั้งหมดคำนวณเป็น Asia/Bangkok (UTC+7) ไม่ขึ้นกับ time zone ของเครื่อง

เอกสารกระบวนการทำงานกับ AI และผลทดสอบ: [`docs/AI_ITERATION.md`](docs/AI_ITERATION.md)
