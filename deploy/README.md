# เอา Muki ขึ้นเซิร์ฟเวอร์ (เข้าได้เฉพาะเครื่องของคุณ)

ภาพรวม:

```
มือถือ / โน้ตบุ๊ก (ลง Tailscale)
        │  https://muki.<tailnet>.ts.net   ← เข้าได้แค่เครื่องในบัญชี Tailscale ของคุณ
        ▼
VM ── tailscale ── web (Caddy: หน้าเว็บ) ── assistant (Muki AI + state.json + Google Calendar)
                                                  ▲
                                         bot (Discord) ┘
```

- ไม่มีพอร์ตเว็บเปิดสู่อินเทอร์เน็ต คนนอกหาเว็บไม่เจอ
- เซิร์ฟเวอร์เสียง Wayu/RVC ไม่ได้ขึ้นไปด้วย (หนักเกินไป) หน้าเว็บใช้เสียงของเบราว์เซอร์แทนเอง
- HTTPS มาจาก Tailscale อัตโนมัติ ซึ่งจำเป็นต่อการใช้ไมค์ในเบราว์เซอร์

## ตอนนี้ใช้อะไรอยู่

| | |
|---|---|
| เครื่อง | Azure for Students · VM `muki` · **Japan East** · Standard_B2ts_v2 (2 vCPU, RAM 1 GB) · Ubuntu 24.04 x64 |
| เข้าเครื่อง | `ssh muki` (ตั้งไว้ใน `~/.ssh/config` บน Mac, user `techito`) |
| เว็บ | `https://muki.<tailnet>.ts.net` (ดูชื่อเต็มในแอป Tailscale) |
| AI | Gemini (`GEMINI_API_KEY`) |
| ค่าใช้จ่าย | ประมาณ $13.5/เดือนจากเครดิต $100 (เครื่อง ~$10 + Public IP ~$3.6, disk P6 64 GB อยู่ในโควตาฟรี) |

ทำไมต้องญี่ปุ่น:
- **ห้ามใช้ East Asia (ฮ่องกง):** Google ไม่เปิด Gemini API ให้ใช้จากฮ่องกง (ขึ้น `User location is not supported`)
- บัญชีนักศึกษาสร้างเครื่องได้เฉพาะบางโซน (policy `RequestDisallowedByAzure`) และสิงคโปร์ไม่มีเครื่องรุ่นฟรี

## ใช้งานประจำ

คำสั่ง docker ทุกตัวรันบนเครื่อง Azure ในโฟลเดอร์ `~/voice-planner/deploy`

| ทำอะไร | คำสั่ง | รันที่ |
|---|---|---|
| เข้าเครื่อง | `ssh muki` | Mac |
| ดูว่ายังทำงานไหม | `docker compose ps` (ต้องเห็น 4 ตัว Up) | Azure |
| ดู log ผู้ช่วย | `docker compose logs -f assistant` (Ctrl+C ออก) | Azure |
| ดู log บอท | `docker compose logs --tail 30 bot` | Azure |
| รีสตาร์ต | `docker compose restart` | Azure |
| อัปเดตระบบ (นาน ๆ ที) | `sudo apt update && sudo apt upgrade -y` | Azure |

วิธีดูว่าอยู่เครื่องไหน: หน้าบรรทัด `mac@TechitoTamani` = Mac, `techito@muki` = เครื่อง Azure

### อัปโค้ดหลังแก้บน Mac

เซิร์ฟเวอร์ดึงโค้ดจาก GitHub (`~/voice-planner` บนเครื่องเป็น git checkout) จึงขึ้นเฉพาะโค้ดที่ commit และ push แล้ว

1. บน Mac: commit แล้ว push (ทำผ่าน PR แล้ว merge เข้า `main` ตามปกติ)

   ```bash
   git push
   ```

2. สั่งเซิร์ฟเวอร์ดึงโค้ดแล้ว build ใหม่ (รันบน Mac ได้เลย):

   ```bash
   ssh muki 'cd ~/voice-planner && git pull && cd deploy && docker compose up -d --build'
   ```

- เซิร์ฟเวอร์ใช้โค้ดจาก branch ไหน: `ssh muki 'cd ~/voice-planner && git log --oneline -1 && git branch --show-current'`
- เปลี่ยน branch (เช่นลองของใน PR ก่อน merge): `ssh muki 'cd ~/voice-planner && git fetch && git switch <branch>'` แล้วตามด้วยคำสั่งข้อ 2
- ย้อนกลับเวอร์ชันเมื่อพัง: `ssh muki 'cd ~/voice-planner && git checkout <commit> && cd deploy && docker compose up -d --build'` (กลับมาของล่าสุดด้วย `git switch main`)
- `.env`, `data/`, `ts-state/` ไม่อยู่ใน git การ pull จึงไม่แตะข้อมูลหรือความลับบนเซิร์ฟเวอร์

> **ห้าม** rsync หรือ scp `server/data` จาก Mac ขึ้นไป ข้อมูลจริงอยู่บนเซิร์ฟเวอร์ (`deploy/data`) ส่งขึ้นไปจะทับงานที่เพิ่มจากมือถือหรือ Discord หาย

### สำรองข้อมูลลง Mac

```bash
rsync -av muki:~/voice-planner/deploy/data/ ~/Desktop/project/muki_project/voice-planner/server/data/
```

ดึงลงอย่างเดียว (ทิศจากเซิร์ฟเวอร์ลง Mac) ไม่ทับข้อมูลบนเซิร์ฟเวอร์

## ไฟล์บนเซิร์ฟเวอร์ (`~/voice-planner/deploy`)

| ไฟล์ | คืออะไร |
|---|---|
| `.env` | key ของ Gemini, Discord, Tailscale และ `GCAL_CALENDAR_ID` (สิทธิ์ 600) |
| `data/state.json` | งานและโปรเจกต์ทั้งหมด (ตัวหลัก) |
| `data/google-service-account.json` | key ของ Service Account สำหรับ Google Calendar (ไม่หมดอายุ) |
| `data/gcal-map.json` | คู่ งาน Muki ↔ นัดใน Google |
| `ts-state/` | ตัวตนของเครื่องใน Tailscale ย้ายโฟลเดอร์นี้ไปเครื่องใหม่ = ได้ลิงก์เดิม |

ทั้งหมดนี้ไม่ขึ้น git อย่าส่งให้ใคร

## ตั้งเครื่องใหม่ตั้งแต่ต้น

### 1. เตรียม Tailscale (ครั้งเดียว)

1. สมัคร https://tailscale.com แล้วลงแอปบนมือถือและ Mac ล็อกอินบัญชีเดียวกัน
2. หน้า admin → **DNS**: เปิด **MagicDNS** และ **HTTPS Certificates**
3. หน้า admin → **Settings → Keys** → **Generate auth key** เก็บไว้ใส่ `TS_AUTHKEY`
   (ถ้าย้ายโฟลเดอร์ `ts-state` จากเครื่องเก่ามา ไม่ต้องใช้ key ใหม่)

### 2. สร้าง VM (Azure Portal)

**Virtual machines → Create → Azure virtual machine**

| ช่อง | ค่า |
|---|---|
| Region | Japan East (หรือโซนอื่นที่ Gemini ใช้ได้ ไม่ใช่ฮ่องกง/จีน) |
| Availability options | No infrastructure redundancy required |
| Image | Ubuntu Server 24.04 LTS – x64 Gen2 |
| Size | B2ats_v2 / B2pts_v2 / B1s ถ้ามี (ฟรี 750 ชม./เดือน) ไม่งั้น B2ts_v2 |
| Authentication | SSH public key → **Use existing public key** → ผลของ `cat ~/.ssh/id_ed25519.pub` |
| Username | `techito` |
| Inbound ports | SSH (22) |
| Disks | Premium SSD **64 GiB (P6)** ← ขนาดที่อยู่ในโควตาฟรี (ค่าเริ่มต้น 30 GB ไม่ฟรี) |
| Networking | ติ๊ก **Delete public IP and NIC when VM is deleted** |

ระวังช่อง SSH key: ถ้าขึ้น "Key pair name" แปลว่า Azure จะสร้างกุญแจใหม่ ให้เปลี่ยนเป็น Use existing public key

### 3. ตั้งชื่อย่อบน Mac

```bash
printf '\nHost muki\n  HostName <Public IP>\n  User techito\n' >> ~/.ssh/config
```

### 4. เตรียมเครื่อง (บนเครื่อง Azure หลัง `ssh muki`)

```bash
sudo apt update && sudo apt upgrade -y
```

เพิ่ม swap 2 GB (RAM 1 GB ไม่พอตอน build):

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

ติดตั้ง Docker แล้วออกเข้าใหม่:

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker $USER && exit
```

```bash
docker run --rm hello-world
```

### 5. ดึงโค้ดและส่งข้อมูล

ดึงโค้ดจาก GitHub (บนเครื่อง Azure):

```bash
git clone https://github.com/Tech-it-o/techito-dashboard.git ~/voice-planner
```

แล้วส่งข้อมูล (บน Mac) เลือกอย่างใดอย่างหนึ่ง:

- **ย้ายจากเครื่องเก่า (ไฟล์สำรอง .tar.gz):**

  ```bash
  scp <ไฟล์สำรอง>.tar.gz muki:~/
  ```

  บนเครื่องใหม่:

  ```bash
  cd ~/voice-planner/deploy && sudo tar xzf ~/<ไฟล์สำรอง>.tar.gz && rm ~/<ไฟล์สำรอง>.tar.gz && chmod 600 .env
  ```

- **เริ่มจากข้อมูลบน Mac:** ส่ง `server/data/` ไปที่ `deploy/data/` แล้วสร้าง `.env` จาก `.env.example`

  ```bash
  rsync -av ~/Desktop/project/muki_project/voice-planner/server/data/ muki:~/voice-planner/deploy/data/
  ```

  บนเครื่อง Azure:

  ```bash
  cd ~/voice-planner/deploy && cp .env.example .env && nano .env && chmod 600 .env
  ```

### 6. เช็กว่า Gemini ใช้ได้จากโซนนี้ (บนเครื่อง Azure)

```bash
export $(grep ^GEMINI_API_KEY= .env) && curl -s https://generativelanguage.googleapis.com/v1beta/openai/chat/completions -H "Authorization: Bearer $GEMINI_API_KEY" -H "Content-Type: application/json" -d '{"model":"gemini-3.5-flash-lite","messages":[{"role":"user","content":"say ok"}]}' | head -c 300; echo
```

เห็นคำตอบ = ใช้ได้ · เห็น `User location is not supported` = ต้องย้ายโซน

### 7. เปิด Muki

```bash
docker compose up -d --build
```

รอบแรก 5–15 นาที แล้วเช็ก `docker compose ps` และ `docker compose logs --tail 30 assistant bot`

### 8. หลังเปิดได้

- **ปิด Muki บน Mac:** `npm run ai`, `npm run bot`, `npm run online` ไม่งั้นมีบอทสองตัวและข้อมูลสองที่
- **จำกัด SSH:** Azure Portal → VM → **Networking** → กฎ SSH → Source = **My IP address**
  (ใช้เน็ตที่อื่นจะ ssh ไม่ได้จนกว่าจะเพิ่ม IP ส่วนเว็บ Muki ยังใช้ได้ทุกที่ผ่าน Tailscale)
- **ตั้งเตือนค่าใช้จ่าย:** Cost Management → **Budgets** → $15/เดือน เตือนที่ 80% และ 100%
- **เช็ก Cost Management หลัง 1–2 วัน** ว่าค่าใช้จ่ายตรงที่คาด

## ย้ายเซิร์ฟเวอร์ไปเครื่องใหม่

1. เครื่องเก่า: `cd ~/voice-planner/deploy && docker compose down` (หยุดก่อนให้ข้อมูลนิ่ง)
2. Mac: ดึงไฟล์สำรอง

   ```bash
   mkdir -p ~/Desktop/project/muki_project/voice-planner/deploy/backup-old && ssh <เครื่องเก่า> 'cd ~/voice-planner/deploy && sudo tar czf - data .env ts-state' > ~/Desktop/project/muki_project/voice-planner/deploy/backup-old/muki-backup.tar.gz
   ```

3. ทำ "ตั้งเครื่องใหม่ตั้งแต่ต้น" ข้อ 2–7 โดยใช้ไฟล์สำรองนี้ในข้อ 5
4. เช็กว่าเครื่องใหม่ใช้ได้ครบแล้วค่อยลบเครื่องเก่า (ติ๊กลบ disk, NIC, Public IP ด้วย)

โฟลเดอร์ `deploy/backup-*/` ไม่ขึ้น git แต่มี key อยู่ ลบทิ้งเมื่อไม่ใช้แล้ว

## Google Calendar

ใช้ **Service Account** (ไม่หมดอายุ ไม่ต้องล็อกอินใหม่) วิธีตั้งดู `server/GOOGLE_CALENDAR.md` หัวข้อ Service Account

- key อยู่ที่ `deploy/data/google-service-account.json`
- ต้องมี `GCAL_CALENDAR_ID=<อีเมลปฏิทิน>` ใน `.env`
- เช็กสถานะ: `curl -s https://muki.<tailnet>.ts.net/api/assistant/gcal` ดู `connected` และ `lastError`

## แก้ปัญหา

| อาการ | ดูอะไร / แก้ยังไง |
|---|---|
| เว็บเปิดไม่ขึ้น | มือถือ/Mac เปิด Tailscale อยู่ไหม · `docker compose ps` ทั้ง 4 ตัว Up ไหม |
| แชต AI ขึ้น 502 | `docker compose logs --tail 50 assistant` · ทดสอบ Gemini ด้วยคำสั่งในข้อ 6 |
| บอท Discord เงียบ | `docker compose logs --tail 30 bot` · `docker compose restart bot` |
| `gcal sync failed` | `invalid_grant` = token แบบล็อกอินหมดอายุ ให้ใช้ Service Account · `403` = ยังไม่ได้แชร์ปฏิทินให้ Service Account |
| build ค้าง/ช้ามาก | `free -h` ต้องมี Swap 2.0Gi |
| ssh ไม่ได้ | IP บ้านเปลี่ยน หรือใช้เน็ตที่อื่น → แก้กฎ SSH ใน Azure Networking |
| ต้องการ Claude แทน Gemini | ใส่ `ANTHROPIC_API_KEY` ใน `.env` หรือใช้ `CLAUDE_CODE_OAUTH_TOKEN` คู่กับ `INSTALL_CLAUDE_CODE=1` แล้ว `docker compose up -d --build` |

## ข้อควรรู้

- **Tailscale ต่อตรง:** `compose.yaml` ตั้ง Tailscale ใช้ UDP 41641 คงที่ เครื่องในบัญชีจึงต่อตรงถึงกันได้ไม่ต้องอ้อมผ่าน relay ถ้าเช็กแล้วยังผ่าน relay (`tailscale ping muki` ขึ้น `via DERP`) ให้เปิด UDP 41641 ขาเข้าใน Network security group ของ VM
- **เพิ่มอุปกรณ์:** ลง Tailscale แล้วล็อกอินบัญชีเดียวกัน · เอาออก: ลบเครื่องนั้นในหน้า admin ของ Tailscale
- **เงื่อนไขของ Anthropic:** การใช้ token แพ็กเกจ claude.ai บนเซิร์ฟเวอร์ที่รันตลอดเวลา ยังไม่ชัดว่าอยู่ในเงื่อนไขการใช้ส่วนตัวหรือไม่ ถ้าจะใช้ Claude ให้ใช้ `ANTHROPIC_API_KEY`
