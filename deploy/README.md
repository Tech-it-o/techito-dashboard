# เอา Muki ขึ้น VPS (เข้าได้เฉพาะเครื่องของคุณ)

ภาพรวม:

```
มือถือ / โน้ตบุ๊ก (ลง Tailscale)
        │  https://muki.<tailnet>.ts.net   ← เข้าได้แค่เครื่องในบัญชี Tailscale ของคุณ
        ▼
VPS ── tailscale ── web (Caddy: หน้าเว็บ) ── assistant (Muki AI + state.json + Google Calendar)
                                                  ▲
                                         bot (Discord) ┘
```

- ไม่มีพอร์ตไหนเปิดสู่อินเทอร์เน็ต คนนอกหาเว็บไม่เจอ
- เซิร์ฟเวอร์เสียง Wayu/RVC ไม่ได้ขึ้นไปด้วย (หนักเกินไปสำหรับ VPS) หน้าเว็บจะใช้เสียงของเบราว์เซอร์แทนเอง
- เปิด HTTPS ให้อัตโนมัติ ซึ่งจำเป็นต่อการใช้ไมค์สั่งด้วยเสียงในเบราว์เซอร์

## 1. เตรียม Tailscale (ครั้งเดียว)

1. สมัครที่ https://tailscale.com แล้วลงแอป Tailscale บนมือถือและโน้ตบุ๊ก ล็อกอินบัญชีเดียวกัน
2. ในหน้า admin → **DNS**: เปิด **MagicDNS** และ **HTTPS Certificates**
3. หน้า admin → **Settings → Keys** → **Generate auth key** (ไม่ต้องติ๊ก Reusable) เก็บ key ไว้ใช้ในข้อ 4

## 2. สร้างเซิร์ฟเวอร์ (Oracle Cloud Always Free)

> ใช้ VPS เจ้าอื่นก็ได้ (Hetzner, DigitalOcean, Vultr): ขอแค่ Ubuntu 24.04, RAM 1 GB ขึ้นไป แล้วข้ามไปข้อ "ติดตั้ง Docker"

1. สมัครที่ https://cloud.oracle.com (ต้องใช้บัตรเครดิตยืนยันตัวตน ไม่ตัดเงินถ้าใช้แค่ของ Always Free)
   - **Home Region** เลือกแล้วเปลี่ยนไม่ได้: แนะนำ Singapore (ใกล้ไทย) เครื่องฟรีสร้างได้เฉพาะใน Home Region จึงเลือกให้ดี
2. เมนู **Compute → Instances → Create instance**
   - **Image:** Canonical Ubuntu 24.04
   - **Shape:** Ampere `VM.Standard.A1.Flex` — 1 OCPU, RAM 6 GB (ยังอยู่ในโควตาฟรี)
   - **Networking:** สร้าง VCN ใหม่ + public subnet และเลือก **Assign a public IPv4 address**
   - **SSH keys:** เลือก Paste public key แล้ววางผลของคำสั่งนี้บน Mac:

     ```bash
     cat ~/.ssh/id_ed25519.pub
     ```
3. กด Create ถ้าขึ้น **Out of capacity** ให้ลองเปลี่ยน Availability Domain หรือลองใหม่ภายหลัง
4. จด **Public IP** ในหน้ารายละเอียดเครื่อง แล้วลองเข้าจาก Mac:

   ```bash
   ssh ubuntu@<Public IP>
   ```

- Oracle เปิดแค่พอร์ต 22 (SSH) ไว้ตั้งแต่แรก ไม่ต้องตั้ง firewall เพิ่ม Muki ไม่ต้องเปิดพอร์ตใดเลยเพราะเข้าผ่าน Tailscale
- เครื่องฟรีที่แทบไม่ได้ใช้งานนาน ๆ อาจถูก Oracle เรียกคืน ถ้ากังวล อัปเกรดบัญชีเป็น Pay As You Go ได้ (ยังไม่เสียเงินถ้าใช้อยู่ในโควตาฟรี) และตั้งวงเงินแจ้งเตือนไว้

### ติดตั้ง Docker (บนเซิร์ฟเวอร์)

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker $USER && exit
```

แล้ว ssh เข้าใหม่ ลองว่าใช้ได้:

```bash
docker run --rm hello-world
```

## 3. ทำ token ของ Claude (บนเครื่อง Mac นี้)

แบบแพ็กเกจ Pro/Max:

```bash
claude setup-token
```

เบราว์เซอร์จะเปิดให้ยืนยัน แล้วได้ token ยาว ๆ มา (เก็บเป็นความลับ ใครได้ไปใช้โควตาของคุณได้)

> แบบ API key แทน: ไม่ต้องทำข้อนี้ ใส่ `ANTHROPIC_API_KEY` ใน `.env` แทน ระบบสลับเป็นโหมด api เอง
>
> แบบ Gemini ฟรี: ไม่ต้องทำข้อนี้เช่นกัน ใส่ `GEMINI_API_KEY` ใน `.env` แทน ระบบสลับเป็นโหมด openai เอง

## 4. ส่งโปรเจกต์และข้อมูลขึ้น VPS

จากเครื่อง Mac (แทน `user@vps` ด้วยของจริง):

```bash
rsync -av --exclude node_modules --exclude server/.venv --exclude server/models --exclude samples --exclude dist ~/Desktop/project/muki_project/voice-planner/ user@vps:~/voice-planner/
```

ย้ายข้อมูลงานและการเชื่อม Google Calendar ไปไว้ใน `deploy/data` (state.json, google-client.json, google-token.json, gcal-map.json):

```bash
rsync -av ~/Desktop/project/muki_project/voice-planner/server/data/ user@vps:~/voice-planner/deploy/data/
```

## 5. ตั้งค่าและเปิดบน VPS

```bash
ssh user@vps
```

```bash
cd ~/voice-planner/deploy && cp .env.example .env && nano .env
```

ใส่ `TS_AUTHKEY`, `CLAUDE_CODE_OAUTH_TOKEN` (หรือ `ANTHROPIC_API_KEY`) และค่าของ Discord (คัดลอกจาก `server/.env` เดิม) แล้ว:

```bash
sudo chown -R 1000:1000 data && chmod 600 .env
```

```bash
docker compose up -d --build
```

รอสักครู่ แล้วเปิดจากมือถือที่ต่อ Tailscale อยู่: `https://muki.<ชื่อ tailnet>.ts.net` (ดูชื่อเต็มได้ในแอป Tailscale)

## 6. ปิดของเดิมบน Mac

บอท Discord กับ `npm run ai` บนเครื่องนี้ต้องปิด ไม่งั้นจะมีบอทสองตัวและข้อมูลสองที่

## ใช้งานประจำ

| ทำอะไร | คำสั่ง (ในโฟลเดอร์ `deploy` บน VPS) |
|---|---|
| ดูสถานะ | `docker compose ps` |
| ดู log ผู้ช่วย | `docker compose logs -f assistant` |
| อัปเดตโค้ดหลัง rsync ใหม่ | `docker compose up -d --build` |
| รีสตาร์ต | `docker compose restart` |
| สำรองข้อมูล | คัดลอกโฟลเดอร์ `deploy/data` |

## ข้อควรรู้

- **เงื่อนไขของ Anthropic:** การใช้ token แพ็กเกจ claude.ai บนเซิร์ฟเวอร์ที่รันตลอดเวลา ยังไม่ชัดว่าอยู่ในเงื่อนไขการใช้ส่วนตัวหรือไม่ ถ้าอยากชัวร์ให้ใช้ `ANTHROPIC_API_KEY`
- **token หลุด = บัญชีหลุด:** อย่าให้ใครเข้า VPS ได้ ถ้าสงสัยว่าหลุด ให้ยกเลิก token ที่ claude.ai แล้วทำข้อ 3 ใหม่
- **Google Calendar:** ล็อกอิน Google ทำบนเซิร์ฟเวอร์ไม่ได้ (ต้องใช้เบราว์เซอร์) ให้ล็อกอินบน Mac ด้วย `npm run gcal-login` แล้ว rsync `server/data/google-token.json` ขึ้นไปแทน
- **อยากให้เข้าอุปกรณ์เพิ่ม:** ลง Tailscale บนเครื่องนั้นแล้วล็อกอินบัญชีเดียวกัน ถ้าจะเอาออก ลบเครื่องนั้นในหน้า admin ของ Tailscale
