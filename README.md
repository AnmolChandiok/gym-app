# Gym app (runs on your PC, no cloud)

Workouts, protein, weigh-ins and gym days, all stored on your own PC.
No account, no Vercel, no database service.

## Start it (Windows)

1. Install **Node.js LTS** from https://nodejs.org (one time, default options).
2. Unzip `gym-app.zip` somewhere permanent, e.g. `Documents\gym-app`.
3. Double-click **`START-GYM-APP.bat`**.
   - The first run installs everything and takes a minute or two.
   - Your browser opens at http://localhost:3000.
   - The black window shows the **iPhone address**, e.g. `http://192.168.1.5:3000`.
4. Keep the black window open while you use the app. Closing it stops the app.

If Windows Firewall asks about Node.js, tick **Private networks** and click **Allow**.

## On your iPhone

1. Connect the phone to the **same Wi-Fi** as the PC.
2. Open the iPhone address from the black window in **Safari**.
3. Tap **Share → Add to Home Screen → Add**.

The app works while the PC is on and running `START-GYM-APP.bat`.
If it stops loading on the phone one day, check the black window: your router may have given the PC a new address.

## What the app does for you

- **Do now:** the card at the top always shows the one thing to do right now, and what to eat if you're behind on protein.
- **Your day:** a timed checklist covering sleep, the Monday weigh-in, protein at breakfast, lunch and dinner, water, the gym or a recovery walk, steps, closing the day, and bed by 11. Items tick themselves off as you log.
- **Gym or rest:** the app decides for you. It spreads your weekly sessions out, gives you a rest day after training, and sends you back to the gym before a 4-day gap.
- **Weights:** every exercise shows today's weight. It goes up automatically when you hit the top of the rep range, holds when you flag pain, and drops after a long break.
- **Clean days:** worked out automatically from your calories unless you tick or untick them yourself. They count toward unlocking the cheat meal.
- **Insights:** your weight-loss pace and projected goal date, protein you're behind on, average sleep, and which weights go up today.

## Optional: steps sent automatically from the iPhone

This only works while the phone is on your home Wi-Fi and the app is running on the PC.

1. On the iPhone, open **Shortcuts → Automation → + → Time of Day**. Set **10:15 PM**, **Daily**, **Run Immediately**.
2. Add the action **Find Health Samples**. Set Type to **Steps** and Start Date to **is today**.
3. Add **Calculate Statistics**: **Sum** of Health Samples.
4. Add **Get Contents of URL** with your iPhone address plus `/api/health`, e.g. `http://192.168.1.5:3000/api/health`.
   - Method: **POST**, Request Body: **JSON**
   - Add a field `steps` (Number) and set it to the **Statistics** result.
   - If you set a password, add the header `x-app-key` with your password.
5. Optional: add the fields `sleepHours` (e.g. 7.5) and `bedTime` (e.g. `22:45`) the same way. The app then marks "in bed by 11" for you.

## Reminders and gym check-in (Progress → Phone access)

- **Reminders** (iPhone: open the app from the Home Screen first): breakfast protein at 7:30, gym day 30 minutes before your gym time, a warning after 4 days without the gym, the Monday weigh-in, and closing the day at 10:30 PM. Reminders skip anything you've already done. They run from a Vercel schedule every 15 minutes, so each can arrive up to about 15–30 minutes late.
- **Gym check-in by location:** at the gym, tap "I'm at the gym — save this spot". After that, opening the app within 200 m of that spot logs a gym day. It only checks when the app is open. For check-in without opening the app, use the Shortcuts automation (Phase 2).

## Gym day logs itself after 15 minutes at Cult

Your gym spot is preset to Cult Rajouri Garden (Plus Code J4W8+CR, Delhi).
- **App open:** with location allowed, staying 15 minutes within 150 m logs the gym day (+1).
- **App closed (recommended):** add two iPhone Shortcuts automations.
  1. Shortcuts → Automation → **+** → **Arrive** → choose Cult Rajouri Garden → **Run Immediately**.
  2. Action **Get Contents of URL**: `https://gym-app-bay-zeta.vercel.app/api/presence`, Method **POST**, Header `x-app-key` = your password, Request Body **JSON** with `event` = `arrive`.
  3. Repeat with **Leave** and `event` = `leave`.

  A stay of 15+ minutes logs the day: on leaving, or by the 15-minute check if you're still there. You get a "+1 gym day" notification. Short visits don't count.

## Plan updates

Changes you and Claude agree on in chat are posted to the app (Today → Plan updates, Progress → Plan updates). If they change a target, such as protein or the goal date, the new value applies automatically.

## Phase 2: widgets and automations

Everything is in the app under **Progress → Widgets & automations**, with copy buttons:
- **Widgets** (free Scriptable app): small, medium and large Home Screen widgets, plus Lock Screen ring, line and inline styles. The script is at `/widget/gym-widget.js` and holds no password; it's stored in Keychain.
- **Auto check-in at Cult:** Shortcuts Arrive/Leave automations posting to `/api/presence`.
- **Steps & sleep:** a 10:15 PM Shortcuts automation posting to `/api/health`.

## Your data

Everything is in **`.data\db.json`** inside the app folder.
Copy that file to Google Drive or a pen drive now and then. It is your whole history.
To move to a new PC, copy the whole folder including `.data`.

## Optional: host it on Vercel (works anywhere, free)

1. On vercel.com, sign up with GitHub. Click **Add New → Project**, pick **gym-app**, then **Import**.
2. Before deploying, open **Environment Variables** and add `APP_KEY` with a long password. This is required, because the Vercel link is public.
3. Click **Deploy**.
4. In the project, open **Storage → Create Database → Upstash for Redis**, choose the free plan, and **Connect** it to the project.
5. Go to **Deployments**, open the **⋯** menu on the newest one, and choose **Redeploy**.
6. Open the `.vercel.app` link in Safari on the iPhone, then **Share → Add to Home Screen**. Enter your password once.

The Vercel copy has its own data. It doesn't share data with the copy on your PC.

## Optional: a password

Anyone on your Wi-Fi can open the app. To require a password:
1. In the app folder, create a file named `.env.local` containing one line: `APP_KEY=yourpassword`
2. Close the black window and start the app again. Enter the password once on each device.

## Optional: start automatically with Windows

1. Press **Win + R**, type `shell:startup`, press Enter.
2. Right-click `START-GYM-APP.bat` → **Create shortcut**, and move the shortcut into that folder.

## Editing

- Exercises, rep ranges and starting weights: `lib\program.ts`
- Quick-add foods and their protein: `lib\foods.ts`

After editing, close the black window and double-click `START-GYM-APP.bat` again.
