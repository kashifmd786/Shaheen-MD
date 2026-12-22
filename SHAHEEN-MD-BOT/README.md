# 🤖 SHAHEEN-MD-BOT v2.0.0

Multi-session WhatsApp bot (Baileys) with a **Telegram pairing + settings panel** and a small web panel.
Har user Telegram se apna WhatsApp pair kar sakta hai aur saari settings buttons se on/off kar sakta hai — code edit karne ki zaroorat nahi.

## ✨ Features

- **Telegram panel (button-driven):** Pair WhatsApp, My Settings toggles, Status, Reconnect, Logout, Channels, Help
- **Owner admin panel** (`/admin`, sirf `OWNER_TELEGRAM_ID` ke liye): Force Join, Channel Auto-React, Connect Message, sessions list, bot name / owner name / prefix change
- **Per-user settings** (har session ki apni, save rehti hain): Public/Private, AI auto-reply, Anti-Call, Anti-Delete, Auto-Read, Auto-React (off/all/me), Auto-Forward, Status Seen/Like/Download
- **Group protection:** Anti-Link (delete / kick), Anti-Status, accept join requests, kick offline members
- **83 WhatsApp commands** (aliases ke sath) — `.menu` likh kar saari list dekhein
- **Secure by default:** koi secret code mein nahi, sab environment variables se; web panel sirf `index.html` + health/status serve karta hai (`.env`/sessions kabhi public nahi)
- **Railway-ready:** `railway.toml`, healthcheck `/health`, graceful shutdown, Volume persistence (`DATA_DIR`)

## 📱 WhatsApp Commands (prefix default `.`)

| Category | Commands |
|---|---|
| General | `menu` `alive` `ping` `uptime` `owner` `settings` `age DD/MM/YYYY` `calc 25*4` |
| Downloaders | `song` `video` `movie` `naat` `tiktok` `insta`/`ig` `instagram` `facebook`/`fb` `apk` `gdrive` |
| Tools | `translate <text> <lang>` `wikipedia` `imagesearch` `api` `base64` `qrcode` `qrscan` `ss <url>` `dp <number>` `imgtourl` `resize` `upscale` `remini` `vv` `jid` `wa` `mf` `mk` |
| Islamic | `quran` `prayer <city>` `dua` `islamicdate` `qibla` `hajj` |
| Group (admin) | `groupinfo` `antilink on/off/kick` `antistatus on/off` `accept` `kickoffline` |
| Owner only | `public` `private` `ai on/off` `anticall` `antidelete` `autoread` `autoreacts on/me/off` `autoforward on/off/add/list` `status on/off` |

> Note: Downloader commands third-party APIs use karte hain — woh APIs kabhi bhi band/change ho sakti hain, inki guarantee nahi di ja sakti.

## ✈️ Telegram Commands

`/start` main menu · `/pair` WhatsApp pair · `/settings` toggles · `/status` · `/reconnect` · `/logout` · `/help`
Owner only: `/admin` · `/setname <name>` · `/setowner <name>` · `/setprefix <symbol>` · `/setownernumber <number>`

---

# 🚀 Setup Guide

## 1) Telegram Bot Token + apni ID

1. Telegram par **@BotFather** ko `/newbot` bhejein, bot banayein, **token** copy karein.
2. **@userinfobot** ko message karke apni **numeric Telegram ID** lein (yeh `OWNER_TELEGRAM_ID` hai).

> ⚠️ **SECURITY:** Purani zip/code mein Telegram token hardcode tha aur share ho chuka hai.
> BotFather mein `/revoke` karke **naya token** banayein aur sirf wahi use karein. Purana token ab safe nahi.
> `.env`, `auth_info/` aur `data/` kabhi GitHub par upload na karein (`.gitignore` inhein rokta hai).

## 2) GitHub par upload

```bash
git init
git add .
git commit -m "SHAHEEN-MD-BOT v2.0.0"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo>.git
git push -u origin main
```
Ya GitHub website par new repository bana kar files drag-and-drop upload kar dein
(`node_modules`, `.env`, `auth_info`, `data` upload **na** karein).

## 3) Railway par deploy

1. [railway.app](https://railway.app) → **New Project → Deploy from GitHub repo** → apni repo select karein.
2. Service → **Variables** mein yeh add karein (poori list `.env.example` mein hai):
   - `TELEGRAM_BOT_TOKEN` = BotFather wala naya token
   - `OWNER_TELEGRAM_ID` = apni Telegram ID
   - `ADMIN_PASSWORD` = web panel ke liye koi strong password
   - `DATA_DIR` = `/data`
   - (optional) `OWNER_NUMBER`, `BOT_NAME`, `FORCE_JOIN=true`, `OPENAI_API_KEY`
3. **Volume (bohat zaroori):** Service → **Volumes → Add Volume**, mount path **`/data`** rakhein.
   Is ke baghair har redeploy/restart par WhatsApp sessions aur settings **reset** ho jayenge aur dobara pair karna hoga.
4. **Settings → Networking → Generate Domain** — web panel is domain par khulega, healthcheck `/health` par hai.
5. Deploy complete honay ke baad Telegram bot ko `/start` bhejein.

## 4) WhatsApp Pair karna

1. Telegram bot mein **📱 Pair WhatsApp** dabayein.
2. Apna number country code ke sath bhejein, maslan `923001234567` (`+` ya spaces nahi).
3. Bot pairing code dega. WhatsApp → **Settings → Linked Devices → Link a Device → "Link with phone number instead"** → code enter karein.
4. Connected message aa jayega. WhatsApp mein `.menu` likh kar commands dekhein.
5. Settings badalne ke liye Telegram mein **⚙️ My Settings** — buttons dabate jayein, sab auto-save hai.

## 💻 Local Run

```bash
npm install
cp .env.example .env   # values fill karein (DATA_DIR khali chhod dein local ke liye)
npm start              # ya: npm run dev
npm run check          # saari files ka syntax check
```
Node.js **18+** chahiye. Bina `TELEGRAM_BOT_TOKEN` ke bhi bot chalega (sirf web/WhatsApp mode);
web pairing ke liye `ADMIN_PASSWORD` set karna hoga.

## ⚙️ Environment Variables

Saari variables `.env.example` mein documented hain. Zaroori wali:
`TELEGRAM_BOT_TOKEN`, `OWNER_TELEGRAM_ID`, `ADMIN_PASSWORD`, `DATA_DIR=/data` (Railway),
`PORT` (Railway khud deta hai), `BOT_NAME`, `OWNER_NAME`, `OWNER_NUMBER`, `PREFIX`,
`FORCE_JOIN`, `CHANNEL_AUTO_REACT`, `CONNECT_MESSAGE`, channel links, `OPENAI_API_KEY`,
aur optional downloader API keys (`DOWNLOADER_API_KEY`, `APK_API_KEY`, `IMGBB_API_KEY`, `GIPHY_API_KEY`).

Bot name / owner name / prefix / toggles Telegram `/admin` se change karne par
`DATA_DIR/settings.json` mein save ho jate hain aur restart ke baad bhi rehte hain.

---

## 🇵🇰 Roman Urdu — Short Summary

1. **Pehle BotFather se naya token** banao (`/revoke` purana wala, woh share ho chuka hai).
2. Code **GitHub** par upload karo (`.env` aur `auth_info` bilkul nahi).
3. **Railway** par GitHub repo se deploy karo, **Variables** mein token + apni Telegram ID + `ADMIN_PASSWORD` + `DATA_DIR=/data` dalo.
4. Railway mein **Volume `/data`** par lagao — warna har deploy par dobara pair karna parega.
5. Telegram bot ko `/start` bhejo → **Pair WhatsApp** → number bhejo → code WhatsApp mein lagao. Bas!
6. Saari settings **⚙️ My Settings** buttons se, aur owner wali settings **👑 Admin Panel** se — asaan!

## 📄 License / Credit

Powered by **SHAHEEN-MD-BOT** · Owner: Muhammad Kashif Sultan
Telegram: https://t.me/shaheen_dev_786 · YouTube: https://youtube.com/@shaheentvofficial
