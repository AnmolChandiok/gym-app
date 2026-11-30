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

## Your data

Everything is in **`.data\db.json`** inside the app folder.
Copy that file to Google Drive or a pen drive now and then. It is your whole history.
To move to a new PC, copy the whole folder including `.data`.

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
