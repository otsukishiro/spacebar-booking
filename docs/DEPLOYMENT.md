# ขึ้นระบบบน Google Cloud Run

เว็บจริง: https://spacebar-115538151772.us-central1.run.app

```
ผู้ใช้ ──HTTPS──> spacebar-xxxx.run.app (Cloud Run) ──> container: Next.js
GitHub Actions: ตรวจ → build → เทสต์ใน container → ขึ้น revision ใหม่ → ตรวจ → สลับผู้ใช้ → เทสต์เว็บจริง
```

ทำไมเลือก Cloud Run
- **ฟรีที่ระดับการใช้งานนี้:** มีโควตาฟรีทุกเดือน และไม่มีคนใช้ก็ไม่มีเครื่องรัน
- **ไม่มีเครื่องให้ดูแล:** ไม่ต้องเปิด port, ลง OS update หรือต่ออายุ certificate
- **ย้อนเวอร์ชันได้ทันที:** ทุก release เป็น revision แยก สลับกลับได้โดยไม่ต้อง build ใหม่

ข้อแลกเปลี่ยน: คนแรกหลังเว็บว่างไปสักพักจะรอเปิดเครื่องเล็กน้อย

**Domain และ Cloudflare:** ตอนนี้ใช้ URL `run.app` ที่ Google ให้ฟรี จึงยังไม่ได้ซื้อโดเมนและไม่ได้ใช้ Cloudflare (เพิ่ม `run.app` เข้า Cloudflare ไม่ได้ เพราะไม่ใช่โดเมนของเรา)

## 1. เตรียม project
1. https://console.cloud.google.com → สร้าง project ใหม่ แล้วผูก Billing account (ต้องใช้บัตร แม้อยู่ในโควตาฟรี)
2. Billing → Budgets & alerts → ตั้งงบ 1 USD พร้อมเตือนทางอีเมล (เตือนอย่างเดียว ไม่ได้ตัดการใช้งาน)

## 2. ขึ้นระบบ
กดไอคอน **Cloud Shell** (`>_`) มุมขวาบน แล้วรัน

```bash
git clone https://github.com/otsukishiro/spacebar-booking.git
cd spacebar-booking
bash deploy/cloudrun.sh PROJECT_ID      # เปลี่ยนเป็น Project ID ของคุณ
```

[`deploy/cloudrun.sh`](../deploy/cloudrun.sh) รันซ้ำได้ จบแล้วพิมพ์ URL ของเว็บและค่าสำหรับขั้นที่ 3

| สิ่งที่สร้าง | ค่า | เหตุผล |
|---|---|---|
| Cloud Run `spacebar` | `us-central1`, 1 CPU, 512 MB, 0–2 เครื่อง | อยู่ในโควตาฟรี และเพดาน 2 เครื่องจำกัดค่าใช้จ่ายถ้ามีคนยิงเว็บ |
| Artifact Registry | เก็บ image ล่าสุด 3 ตัว | พื้นที่ฟรีมีจำกัด |
| บัญชี `spacebar-run` | ไม่มีสิทธิ์ใด ๆ | แอปถูกเจาะก็เข้าถึงอย่างอื่นใน project ไม่ได้ |
| บัญชี `spacebar-deploy` | push image และแก้ service นี้เท่านั้น | ใช้โดย GitHub Actions |
| Workload Identity Federation | เชื่อเฉพาะ branch `main` ของ repo นี้ | ไม่ต้องสร้างหรือเก็บ key |

**ถ้า `docker push` ขึ้น `connection refused`** (เครือข่ายของ Cloud Shell เจอจริงตอนขึ้นระบบครั้งแรก) ให้สร้าง service ด้วยหน้าตัวอย่างของ Google ก่อน แล้วให้ GitHub ส่งเว็บจริงขึ้นแทนในขั้นที่ 3

```bash
gcloud run deploy spacebar --project=PROJECT_ID --region=us-central1 --quiet \
  --image=us-docker.pkg.dev/cloudrun/container/hello \
  --service-account=spacebar-run@PROJECT_ID.iam.gserviceaccount.com \
  --allow-unauthenticated --cpu=1 --memory=512Mi --min-instances=0 --max-instances=2 \
  --concurrency=80 --timeout=30 --cpu-boost \
&& bash deploy/cloudrun.sh PROJECT_ID
```

## 3. เปิด CI/CD
GitHub → Settings → Secrets and variables → Actions → **Variables** → เพิ่มสองค่าที่สคริปต์พิมพ์ออกมา แล้วไปที่ Actions → CI/CD → **Run workflow**

| Job | ทำอะไร |
|---|---|
| check | lint, types, unit test, `npm audit` ของแพ็กเกจที่ใช้จริง |
| image | build Docker image แล้วรัน e2e ทุกชุดกับ container |
| release | ส่ง image ตัวเดียวกันขึ้น Cloud Run โดยยังไม่ให้ผู้ใช้เข้า → ตรวจ `/api/health` → สลับผู้ใช้ → รัน e2e กับเว็บจริง → ถ้าไม่ผ่าน กลับ revision เดิมเอง |

## Environment variables
ระบบนี้ไม่มีค่าลับ ข้อมูลเดโมอยู่ในเบราว์เซอร์ของผู้ใช้

| ชื่อ | อยู่ที่ | ใช้ทำอะไร |
|---|---|---|
| `GCP_PROJECT_ID`, `GCP_PROJECT_NUMBER` | GitHub Actions variables | ปลายทางที่จะ release |
| `APP_VERSION` | ฝังใน image ตอน build | commit ที่ `/api/health` รายงาน |
| `PORT` | Cloud Run ตั้งให้ | port ที่แอปรับ request |
| `HOSTNAME` | ค่าเริ่มต้นใน image | ให้แอปรับ request จากนอก container |

ถ้าวันหน้ามีค่าลับ ให้เก็บใน Secret Manager แล้วผูกกับ Cloud Run ด้วย `--set-secrets` ห้ามใส่ใน repo หรือใน Dockerfile

## ดูแลระบบ
ใน Cloud Shell

```bash
gcloud config set project PROJECT_ID
gcloud config set run/region us-central1

gcloud run services describe spacebar                 # สถานะและ URL
gcloud run services logs read spacebar --limit 50     # log
gcloud run revisions list --service spacebar          # ประวัติ release

# restart: สร้าง revision ใหม่จาก image เดิม แล้วสลับไป
gcloud run services update spacebar --update-labels restarted=$(date +%s)
gcloud run services update-traffic spacebar --to-latest

# ย้อนเวอร์ชัน
gcloud run services update-traffic spacebar --to-revisions REVISION=100
```

แอปล้ม Cloud Run เปิดตัวใหม่ให้เอง

เลิกใช้: `gcloud run services delete spacebar` และ `gcloud artifacts repositories delete spacebar --location us-central1` (ถ้า project นี้มีแค่ SPACEBAR จะ Shut down ทั้ง project ก็ได้)

รันบนเครื่องตัวเอง: `docker build -t spacebar . && docker run --rm -p 8080:8080 spacebar` แล้วเปิด http://localhost:8080

## ความปลอดภัย
- เปิดสู่อินเทอร์เน็ตเฉพาะ HTTPS ผ่าน Cloud Run
- Container รันด้วย user `node` ไม่ใช่ root
- Security headers: HSTS, CSP (กันฝังใน iframe), nosniff, Referrer-Policy, Permissions-Policy
- Actions ทุกตัวตรึงด้วย commit SHA และให้สิทธิ์เท่าที่แต่ละ job ใช้

## ผลที่ทดสอบแล้ว
ทดสอบกับ https://spacebar-115538151772.us-central1.run.app เมื่อ 24 ธ.ค. 2569 ผลดิบอยู่ใน `docs/*-results*.json` ภาพใน `docs/screenshots/`

| ชุด | ครอบคลุม | ผล |
|---|---|---|
| `run.mjs` | จองจนจบ, หน้าการจอง, หน้าเจ้าหน้าที่ (desktop, มือถือ) | 72/72 |
| `cases.mjs` | กติกา, สลิป, ยกเลิก, no-show, อนุมัติ, เช็กอิน | 48/48 |
| `ux-spec.mjs` | ตรงตามสเปก UX/UI และข้อความ validation | 136/136 |
| `axe.mjs` | accessibility | 14/14 หน้า |
| HTTPS และ headers | HSTS, CSP, nosniff, X-Frame-Options | ครบ |

Release แรกผ่าน CI/CD: [run 51387696544](https://github.com/otsukishiro/spacebar-booking/actions/runs/51387696544)

ข้อควรรู้: เทสต์ใช้วันจริงของไทย ถ้ารันคร่อมเที่ยงคืนพอดีอาจล้มเพราะวันเปลี่ยนกลางทาง ให้รันใหม่
