# The Car Vault: cars.revtherapy.co

One data file per car. The site builds itself.

```
data/site.json              links, Umami id, vote counter, gear picks
data/cars/*.json            one file per car         -> cars.revtherapy.co/<make>/<slug>/
data/comparisons/*.json     one file per head-to-head -> cars.revtherapy.co/compare/<file-name>/
/garage/                   My Garage: built by garage_page() in build.py, runs on assets/garage.js + cars.json (new cars appear by themselves)
assets/vault.css, vault.js  design + behaviour (search, compare tool, votes, gallery, gear strip)
build.py                    turns the data into pages (you never run it yourself, GitHub does)
car-template.json           copy this to start a new car
```

Every time you change a file on GitHub, the site rebuilds by itself in about a minute
(Actions tab: green tick = live).

---

## One-time setup (about 15 minutes)

### 1. Create the repository
1. On GitHub: **New repository**, name it `revtherapy-cars`, set it to **Public**, create it.
2. Click **uploading an existing file**, then drag in **everything inside the `revtherapy-cars` folder**
   (the folders `data`, `assets`, `.github` and the files `build.py`, `CNAME`, `README.md`, `car-template.json`, `.gitignore`).
   - On a Mac, `.github` is a hidden folder. In Finder press **Cmd + Shift + .** to see it before dragging.
   - Commit to the `main` branch.

### 2. Turn on GitHub Pages
1. Repository **Settings > Pages**.
2. Under **Build and deployment > Source**, pick **GitHub Actions**.
3. Go to the **Actions** tab. If the first run hasn't started, open "Build and deploy the Car Vault" and press **Run workflow**.

### 3. Point cars.revtherapy.co at it
1. Log in where you bought `revtherapy.co` (the place where you added the DNS records for Systeme.io).
2. Add one DNS record:
   | Type  | Name / Host | Value / Points to      |
   |-------|-------------|------------------------|
   | CNAME | `cars`      | `oanthony21.github.io` |
3. Back on GitHub: **Settings > Pages > Custom domain**, type `cars.revtherapy.co`, Save.
4. When the DNS check turns green (from a few minutes up to a few hours), tick **Enforce HTTPS**.

This doesn't touch your Systeme.io site or your other repo. `www.revtherapy.co` keeps working exactly as before.

### 4. Tell Google
1. Google Search Console: **Add property > Domain** `revtherapy.co` (covers www and cars), or URL prefix `https://cars.revtherapy.co/`.
2. **Sitemaps**: submit `https://cars.revtherapy.co/sitemap.xml`.

### 5. Link it from the homepage
Upload the new `home.js` (in the `revtherapy-assets` folder of this package) to your `revtherapy-assets` repo.
It adds **Car Vault** to the menu. The link is set by `vaultUrl` at the top of the file.

### 6. Test one vote
Open any comparison page and vote once. Then check your "Rev.Therapy votes" Google Sheet: a new row should appear
with the comparison's name (for example `vault-911-gt3-vs-gt3-rs`). The Ferrari 812 vs Aventador page uses
battle `1`, so its votes add to Sound Battle #1 on the homepage.
If no row appears, the vote counter only accepts numbers: send me `vote-counter.gs` and I'll update it.

---

## Adding a car (the weekly routine)

1. Copy `car-template.json`, rename it `make-model.json` (for example `bmw-m3-g80.json`), fill it in.
2. On GitHub, open `data/cars`, **Add file > Upload files**, drop it in, commit.
3. Done: the page, the make page, the search, the compare tool and the sitemap all update on their own.

Rules that keep the Vault trustworthy (and Google happy):
- **Only official figures.** Use the manufacturer's press release or spec sheet and list it in `sources`.
  If there is no official number, leave it `null`. The page shows "—".
- **Write the text yourself.** No copy-paste from Wikipedia or magazines.
- **Photos:** only free-licence Wikimedia Commons files (`"file"` = the exact file name, plus `"by"` and `"lic"`),
  or your own photos (`"url"` instead of `"file"`). Never images from Google or reposted videos.

### Spec fields
| Field | Example | Notes |
|---|---|---|
| `power` | `{ "ps": 525, "rpm": "8,500" }` or `{ "hp": 500 }` | PS/CV for European/Japanese cars, hp for US cars. The other unit is converted automatically |
| `torque` | `{ "nm": 465, "rpm": "6,300" }` or `{ "lbft": 418 }` | Add `"note": "engine only"` for hybrids |
| `zero_to_100` | `3.2` | seconds, or `null` |
| `top_speed` | `{ "kmh": 296 }` | add `"plus": true` for ">340", `"limited": true` for limited cars |
| `weight_kg` | `1525` | optional, with `"weight_note": "dry"` / `"DIN"` / `"EU"` |

### Adding a comparison
Create `data/comparisons/<a>-vs-<b>.json` with `"a"` and `"b"` = the two car **file names without `.json`**.
Copy one of the existing files for the format. Add `"video"` with a TikTok link to show it next to the vote.

### Adding your videos to a car
In the car file: `"videos": [ { "title": "Revuelto launch", "url": "https://www.tiktok.com/@rev.therapy/video/..." } ]`
(TikTok, YouTube Shorts and Instagram reels links all work.)

If a build fails (red cross in Actions), open it: the error says which file and which field is wrong.
