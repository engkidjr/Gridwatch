# GRIDWATCH GH — Frontend (Community Power Outage Log & Backup Planner)

**Course:** CS3139 — Web Technologies (End of First Semester Examination 2026/2027)  
**Selected Question:** Question 1 — GRIDWATCH GH (60 Marks)

## Project Overview

GRIDWATCH GH helps households, students, and small businesses across Ghana log unplanned power outages ("dumsor"), monitor voltage fluctuations, share backup power tips, and plan work/study around electricity patterns.

This repository contains the **Frontend** (HTML, CSS, JavaScript) designed for deployment on **GitHub Pages**. It communicates with the separate **Node.js + PostgreSQL Backend** hosted on **Render**.

## Deployment Links

- **Frontend (GitHub Pages):** `https://engkidjr.github.io/Gridwatch/`
- **Backend API (Render):** `https://<your-render-service>.onrender.com/api`
- **Backend Repository:** `https://github.com/engkidjr/GridBackend`

> Configure your deployed Render API URL in `config.js` (`API_BASE_URL`).

## Demo Login Details

| Role | Email | Password |
| --- | --- | --- |
| Standard User | `testuser@example.com` | `password123` |
| Admin Moderator | `admin@gridwatch.gh` | `admin123` |

## Feature Checklist

### 1. Accounts & Location Profiles (15 Marks)
- ✅ User registration and login (`index.html`)
- ✅ Set neighborhood/area and preferred backup setup (Inverter, Solar, Power Bank, Generator, None)
- ✅ Edit profile details (`profile.html`)

### 2. Outage & Power Status Feed (15 Marks)
- ✅ Post live power status reports (Area, Status: Power On / Outage / Low Voltage, notes, timestamp) (`feed.html`)
- ✅ Search and filter by area, status, or recency/confirmations

### 3. Community Advisories, Tips & Verification (15 Marks)
- ✅ Confirm/upvote recent reports to improve reliability
- ✅ Safety & Energy-Saving Tips section with category filters and bookmarking (`tips.html`)
- ✅ Recent 24h area status summary card for the user's chosen area

### 4. Admin Moderation & Insights (15 Marks)
- ✅ Admin actions restricted to `admin` role (`admin.html` + backend middleware)
- ✅ Verify or remove false/spam outage reports
- ✅ Publish **and edit** official safety advisories
- ✅ Display platform metrics (total reports, active outage areas, registered users)

## Installation Instructions (Run Locally)

1. Clone this repository:
   ```bash
   git clone https://github.com/engkidjr/Gridwatch.git
   cd Gridwatch
   ```
2. Update `config.js` to point `API_BASE_URL` to your local or Render backend (for example `http://localhost:4000/api`), or keep `USE_MOCK_FALLBACK: true` for offline preview.
3. Open `index.html` using VS Code **Live Server** or run:
   ```bash
   npx serve .
   ```

## AI Accountability & Attribution Log

| AI Tool | Tasks Assisted | What I Modified / Verified Myself |
| --- | --- | --- |
| Antigravity (AI coding assistant) | Splitting the single-file prototype into separate HTML/CSS/JS files, scaffolding `config.js` and `apiFetch()` client integration, and adding advisory editing UI | Verified original layout/styling consistency, tested form flows across all 5 pages, configured my own GitHub Pages and Render URLs, and reviewed all DOM IDs and API payload fields |

**Personal Reflection:**  
Separating the single-file prototype into multi-page HTML files initially caused a mismatch between the frontend `upvotedByUser` flag and the API response, as well as a missing `areaSummaryTitle` check in `renderAll()`. Running automated DOM and syntax checks helped me catch and align both issues cleanly so the area consensus summary and upvote confirmation states stay consistent across pages.
