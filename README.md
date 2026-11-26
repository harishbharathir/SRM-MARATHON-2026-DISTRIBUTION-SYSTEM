# SRM RUN 6.0 — Real-Time Jersey & Meal Distribution System

A full-stack real-time marathon distribution operations hub for **SRM RUN 6.0**, built with **Express + Socket.IO + In-Memory Static Dataset + React + Vite + Tailwind CSS** (no database required).

## Key Features

- **Database-Free Static Startup (`server/data/participants.json`)**: Preloads the 785 registered participants directly from the committed static dataset on startup with zero external DB setup—ready for Render or standalone Node deployment. Primary `SM`/`SF`/`EM`/`EF` Bib IDs are active and `Master Bib ID` (`TSRMR-*`) aliases are also searchable without double-counting.
- **Dual Distribution Modes (`Jersey` ↔ `Meal`)**: Switch globally from the top bar or Admin panel and broadcast mode changes instantaneously via Socket.IO to all synced counters, or pin individual counters to Jersey-only / Meal-only.
- **Bib ID or Mobile Number Lookup**: Enter Bib IDs (`SF101`, `SM101`, `TSRMR-SF001`, etc.), 10-digit / `+91` mobile numbers, or partial names. Automatically handles multiple runners registered under the same mobile number.
- **Unmistakable Already-Claimed Warnings**: Prevents double distribution across concurrent counter scans, immediately displaying who claimed the item, at which counter, and the exact timestamp while logging duplicate attempts.
- **Multi-Counter Real-Time Presence & Analytics**: Add/rename/pause unlimited counters (`Counter 1`, `Counter 2`, `Counter 3`, ...), track live socket presence, and monitor size-wise inventory, category progress, and throughput live.
- **Flexible Excel Import & Report Exports**: Upload `.xlsx`, `.xls`, or `.csv` files with automatic header detection and column mapping. Download styled multi-sheet Excel (`.xlsx`) and `.csv` reports filtered by scope (`All`, `Jersey Claimed/Pending`, `Meal Claimed/Pending`, `Duplicate Warnings`).

## Quick Start

```bash
npm install
npm run build
npm start
```

### Deploy on Render (No Database Required)
- **Build Command**: `npm install --include=dev && npm run build`
- **Start Command**: `npm start`

Open **http://localhost:3000** (or any of the LAN IP URLs printed in the terminal for multi-device counter laptops/tablets on the same Wi-Fi).

For development with hot-reload:
```bash
npm run dev
```
