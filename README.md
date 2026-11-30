# Gym app: Phase 1

A home-screen web app for workouts, protein, weigh-ins and gym days. It runs free on Vercel with Upstash Redis.

## Run it on your Windows PC (localhost)

1. Install **Node.js LTS** from nodejs.org. Use the default options.
2. Unzip `gym-app.zip`, open the `gym-app` folder, click the address bar, type `cmd` and press Enter.
3. Create your key file. Replace `my-secret-key` with your own password:
   `echo APP_KEY=my-secret-key> .env.local`
4. `npm install` (first time only)
5. `npm run build`
6. `npm start -- -H 0.0.0.0`
7. Open http://localhost:3000 and enter your key.

Your data is saved in `.data\db.json` inside the folder, so back up that file.

**Opening it on your iPhone over home Wi-Fi:**
1. In another Command Prompt, run `ipconfig` and note the **IPv4 Address**, e.g. `192.168.1.5`.
2. On the iPhone, open `http://192.168.1.5:3000` in Safari. You can Add to Home Screen too.
3. When Windows Firewall asks about Node.js, allow it on **Private networks**.

This only works while the PC is on and the phone is on the same Wi-Fi. Use Vercel (below) for anywhere-access, the Cult automation and widgets.

## Put it on your iPhone (from a Windows PC, about 15 minutes)

### 1. Put the code on GitHub
1. Unzip `gym-app.zip` on your PC.
2. Go to github.com and click **+ → New repository**. Name it `gym-app`, choose **Private**, then **Create repository**.
3. On the empty repo page, click **uploading an existing file**.
4. Open the unzipped `gym-app` folder. Select **everything inside it** (the `app`, `components`, `lib`, `public` folders and all the files) and drag it into the browser.
5. Click **Commit changes**.

### 2. Deploy on Vercel
1. Go to vercel.com and **sign up with GitHub**.
2. Click **Add New… → Project**, pick `gym-app`, then **Import**.
3. Open **Environment Variables** and add:
   - Name: `APP_KEY`
   - Value: a long private password, e.g. `rajouri-133-to-107-xk29fq`. Save it somewhere; you'll type it once on your phone.
4. Click **Deploy**. After about a minute you get a link like `https://gym-app-xxxx.vercel.app`.

### 3. Connect the free database
1. In your Vercel project, open the **Storage** tab, then **Create Database → Upstash → Redis** (free plan). Connect it to the project.
2. Go to **Deployments**, open the `…` menu on the latest deployment, and choose **Redeploy** so the app picks up the database.
   Until you do this, the app shows a yellow "No database connected" banner and your data is not saved.

### 4. Add it to your Home Screen
1. Open your Vercel link in **Safari** on the iPhone.
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the Home Screen icon and enter your `APP_KEY` once.

> The Home Screen app keeps its own login, separate from Safari. Enter the key inside the Home Screen app itself.

### 5. Enter your history once
- **Logs → Gym days**: tap each past day from your Cult history.
- **Logs → Weigh-in**: add your current weight (133) and waist.
- **Progress → Settings**: set **Block start** to the Monday you begin week 1.

## Endpoints (used in Phase 2)
All of these need the header `x-app-key: <your key>`.
- `POST /api/gym`: marks today as a gym day (India time). The Shortcuts "arrive at Cult" automation calls this.
- `GET /api/summary`: the numbers the Scriptable widgets show.

## Editing
- Exercises, rep ranges and starting weights: `lib/program.ts`
- Quick-add foods and their protein: `lib/foods.ts`

Edit a file on GitHub (the pencil icon) and commit. Vercel redeploys on its own.
