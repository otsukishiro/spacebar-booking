# ขึ้นระบบบน Cloud (Free Tier) + Cloudflare

```
ผู้ใช้ ──HTTPS──> Cloudflare (DNS, TLS) <──tunnel ขาออก── VM: cloudflared ──> app:3000
GitHub Actions: ตรวจ → build → เทสต์ใน container → ghcr.io <──ดึงทุก 1 นาที── VM: update.sh
```

ทำไมเลือกแบบนี้
- **Cloudflare Tunnel แทนการเปิด port 80/443:** VM ไม่ต้องเปิด port ให้เว็บเลย ไม่ต้องจัดการ certificate และไม่มีใครข้าม Cloudflare ไปยิง IP ตรงได้
- **VM ดึง release เอง แทนการให้ GitHub SSH เข้าไป:** ไม่ต้องเก็บ SSH key ใน GitHub ข้อแลกเปลี่ยนคือ release ช้าลงไม่เกินราว 1 นาที
- **Build บน GitHub ไม่ใช่บน VM:** เครื่องฟรีมี RAM ราว 1 GB ไม่พอ build อย่างสบาย ส่วนแอปที่รันจริงใช้ราว 40 MB

## 1. Domain
1. ซื้อโดเมนกับผู้ขายรายใดก็ได้ (ซื้อที่ Cloudflare Registrar จะข้ามขั้นเปลี่ยน nameserver ได้)
2. ดูราคา**ปีต่ออายุ**ด้วย ไม่ใช่แค่ปีแรก และเปิด WHOIS privacy

## 2. Cloudflare
1. Add a domain → แผน Free
2. ถ้าซื้อที่อื่น นำ nameserver 2 ตัวที่ Cloudflare ให้ไปใส่ที่ผู้ขาย รอสถานะ **Active**
3. SSL/TLS → เปิด **Always Use HTTPS** และตั้ง Minimum TLS เป็น 1.2
4. Networking → Tunnels → สร้าง tunnel ชื่อ `spacebar` แล้วเก็บ token (ข้อความยาวขึ้นต้น `eyJ`)
5. เพิ่ม public hostname ของ tunnel: โดเมนที่ต้องการ → Service `http://app:3000`

Token คือรหัสผ่านของ tunnel ใส่บน VM เท่านั้น ห้ามใส่ใน repo, แชท หรือภาพหน้าจอ

## 3. VM
ใช้ Ubuntu LTS หรือ Debian ได้ทั้ง amd64 และ arm64 ตัวอย่างบน Google Cloud:

1. Compute Engine → Create instance: `e2-micro`, region `us-west1`, `us-central1` หรือ `us-east1`, Standard persistent disk ไม่เกิน 30 GB (นอกเงื่อนไขนี้ไม่ฟรี)
2. ไม่ต้องติ๊ก Allow HTTP/HTTPS traffic
3. VPC network → Firewall: ลบ `default-allow-ssh` และ `default-allow-rdp` แล้วเพิ่มกฎ TCP 22 จาก `35.235.240.0/20` (IAP) เท่านั้น ปุ่ม SSH ในหน้าเว็บยังใช้ได้
4. Billing → Budgets & alerts: ตั้งเตือนไว้ เผื่อมีค่าใช้จ่ายนอก free tier เช่น external IP

## 4. รันระบบ
ก่อนครั้งแรก: ให้ workflow **CI/CD** ผ่านหนึ่งรอบ แล้วตั้ง package `spacebar-booking` ใน GitHub (Packages → Package settings → Change visibility) เป็น **Public** เพื่อให้ VM ดึงได้โดยไม่ต้องมี token

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/otsukishiro/spacebar-booking.git
cd spacebar-booking
sudo bash deploy/setup.sh     # ถาม tunnel token แล้วทำที่เหลือให้
```

สคริปต์ติดตั้ง Docker, เพิ่ม swap 1 GB, เปิดอัปเดตความปลอดภัยอัตโนมัติ, ขึ้น release แรก และตั้ง timer รันซ้ำได้

## 5. เปิด CI/CD ครบวงจร
GitHub → Settings → Secrets and variables → Actions → **Variables** → เพิ่ม `APP_URL` เช่น `https://spacebar.example.com` (ไม่มี `/` ท้าย)

จากนั้นทุกครั้งที่ push เข้า `main`:

| Job | ทำอะไร |
|---|---|
| check | lint, types, unit test, `npm audit` ของแพ็กเกจที่ใช้จริง |
| image | build Docker image แล้วรัน e2e ทุกชุดกับ container |
| publish | ส่ง image (amd64, arm64) ขึ้น ghcr.io |
| release | รอจนเว็บจริงรายงาน commit นี้ที่ `/api/health` แล้วรัน e2e กับเว็บจริง |

ไม่ต้องตั้ง secret เองใน GitHub (`GITHUB_TOKEN` ออกให้อัตโนมัติเฉพาะรอบนั้น)

## Environment variables

| ชื่อ | อยู่ที่ | ลับไหม | ใช้ทำอะไร |
|---|---|---|---|
| `TUNNEL_TOKEN` | `/opt/spacebar/.env` บน VM (root อ่านได้คนเดียว) | **ลับ** | เชื่อม tunnel |
| `IMAGE` | `/opt/spacebar/.env` | ไม่ | image ที่ติดตาม |
| `APP_VERSION` | ฝังใน image ตอน build | ไม่ | commit ที่ `/api/health` รายงาน |
| `PORT`, `HOSTNAME` | ค่าเริ่มต้นใน image | ไม่ | ที่อยู่ที่แอปรับ request |
| `APP_URL` | GitHub Actions variable | ไม่ | เว็บที่ CI ตรวจหลัง release |

ตัวอย่างอยู่ที่ [`deploy/.env.example`](../deploy/.env.example)

## ดูแลระบบ

```bash
sudo docker ps                                     # สถานะ
sudo docker logs --tail 50 spacebar-app-1          # log แอป
sudo docker logs --tail 50 spacebar-tunnel-1       # log tunnel
sudo docker restart spacebar-app-1                 # restart
sudo /opt/spacebar/update.sh                       # ขึ้น release ล่าสุดทันที
sudo journalctl -u spacebar-update -n 50           # ประวัติ release
```

- เครื่องรีบูตหรือแอปล้ม: กลับมาเอง (`restart: unless-stopped` + timer)
- Release ใหม่ไม่ผ่าน health check: `update.sh` ถอยกลับตัวก่อนหน้าเอง และไม่ลองตัวที่เสียซ้ำ
- ย้อนเวอร์ชันเอง: `git revert` แล้ว push
- แก้ `deploy/compose.yaml` หรือ `update.sh`: `git pull` แล้วรัน `setup.sh` บน VM อีกครั้ง

## ความปลอดภัย
- ไม่มี container ไหนเปิด port สู่เครื่องหรืออินเทอร์เน็ต
- แอปรันด้วย user `node`, ระบบไฟล์อ่านอย่างเดียว, ตัด Linux capabilities ทั้งหมด, จำกัด RAM
- Security headers: HSTS, CSP (กันฝังใน iframe), nosniff, Referrer-Policy, Permissions-Policy
- Actions ทุกตัวตรึงด้วย commit SHA และให้สิทธิ์เท่าที่แต่ละ job ใช้

## ผลที่ทดสอบแล้ว
ทดสอบ image และสคริปต์ release ใน Docker บนเครื่องพัฒนา (registry จำลอง): release แรก, อัปเดต, เวอร์ชันเสียแล้วถอยกลับ, แอปหยุดแล้วกลับมา, registry ล่มแล้วเว็บยังอยู่ และ e2e ทุกชุดกับ container

ผลบนโดเมนจริง: **ยังไม่ได้ทดสอบ รอขึ้นระบบ**
