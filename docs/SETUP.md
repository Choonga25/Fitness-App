# Setting up GetJacked

This guide gets the app running on the internet for free, step by step. It assumes a Windows PC without Docker. Allow about 30 minutes.

You'll create two free accounts:

| Service | What it does | Free plan |
| --- | --- | --- |
| [Supabase](https://supabase.com) | Database, sign-in and private photo storage | 2 projects, 500 MB database, 1 GB files |
| [Vercel](https://vercel.com) | Hosts the website | Hobby plan, for personal non-commercial use |

> **Two things to know about the Supabase free plan.** A project is paused after 7 days with no activity (open the app at least once a week, or restore it from the Supabase dashboard). And it has no automatic backups, so use the app's backup export once it arrives in Phase 8.

## 1. Install the tools on your PC

1. Install **Node.js 22 LTS** from [nodejs.org](https://nodejs.org) (choose the Windows installer and accept the defaults).
2. Open **PowerShell** and turn on pnpm, the package manager this project uses:
   ```powershell
   corepack enable
   ```
3. Install **Git** from [git-scm.com](https://git-scm.com/download/win) if you don't have it.
4. Download the code:
   ```powershell
   git clone https://github.com/Choonga25/Fitness-App.git
   cd Fitness-App
   pnpm install
   ```

## 2. Create the Supabase projects

You'll make two projects: **getjacked** for real use and **getjacked-dev** for trying changes. (Without Docker you can't run Supabase on your PC, so the dev project stands in for it.)

For each project:

1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard) and choose **New project**.
2. Name it, pick a strong database password (save it in your password manager), and choose the region **Sydney (ap-southeast-2)**.
3. When it's ready, open **Authentication → Sign In / Providers** and turn **off** "Allow new users to sign up". This keeps the app invite-only.
4. In the same area, under **Email**, set the minimum password length to **12** and password requirements to **lowercase, uppercase letters and digits**.
5. Check **Authentication → Multi-Factor** has **TOTP (authenticator app)** enabled. It's free.

### Load the database structure

From the `Fitness-App` folder in PowerShell (repeat for each project):

```powershell
pnpm exec supabase login
pnpm exec supabase link --project-ref YOUR_PROJECT_REF
pnpm exec supabase db push
```

`YOUR_PROJECT_REF` is the code in the project's dashboard address, for example `abcdefghijklmnop` in `supabase.com/dashboard/project/abcdefghijklmnop`. `db push` asks for the database password from step 2. It doesn't need Docker.

### Create your login

Do this **after** `db push`, so your default settings and meal categories are created with the account.

Open **Authentication → Users → Add user → Create new user**. Enter your email and a strong password (at least 12 characters with upper case, lower case and a number), and tick **Auto confirm user**.

## 3. Run the app on your PC

1. Copy the example settings file:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. In the **getjacked-dev** project, open **Project Settings → API Keys** and fill in `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`: the Project URL, from **Project Settings → Data API**
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the **publishable** key
   - `SUPABASE_SECRET_KEY`: the **secret** key (keep this private; never share or commit it)
   - `FOOD_API_CONTACT`: your email address. Open Food Facts requires apps to send a contact email with each request.
   - `USDA_API_KEY`: your free key from [api.data.gov/signup](https://api.data.gov/signup/) (keep this private)
3. Start the app:
   ```powershell
   pnpm dev
   ```
4. Open http://localhost:3000 and sign in.

## 4. Put it online with Vercel

1. Sign in at [vercel.com](https://vercel.com) with your GitHub account and choose **Add New → Project**.
2. Import **Choonga25/Fitness-App**. Vercel detects Next.js automatically.
3. Under **Environment Variables**, add the three values from the **getjacked** (production) project, as in step 3, plus `FOOD_API_CONTACT` and `USDA_API_KEY`. If the project already exists, add them under **Settings → Environment Variables** and redeploy.
4. Click **Deploy**. You'll get an address such as `https://fitness-app-yourname.vercel.app`.
5. Optional but faster: in the Vercel project, **Settings → Functions → Function Region**, choose **Sydney (syd1)**.
6. Back in Supabase (**getjacked** project), open **Authentication → URL Configuration**:
   - **Site URL**: your Vercel address
   - **Redirect URLs**: add `https://YOUR-VERCEL-ADDRESS/auth/confirm`

   This makes password-reset emails link back to your app.

Every push to `main` on GitHub now redeploys automatically.

## 5. Add it to your iPhone

1. Open your Vercel address in **Safari** and sign in.
2. Tap **Share → Add to Home Screen → Add**.
3. Open GetJacked from the home screen. It runs full-screen like an app.

## 6. Turn on two-factor sign-in (recommended)

In the app, open **Settings → Security → Set up two-factor sign-in**, scan the QR code with an authenticator app, and enter the code. From then on the database itself refuses any session that hasn't entered a code.

## Password reset emails

Supabase's built-in email sender is limited to a few emails an hour and is meant for testing, but it works for one person. If reset emails don't arrive, check spam, or set up a free SMTP provider later under **Project Settings → Authentication → SMTP**.
