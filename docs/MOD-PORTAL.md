# Mod portal: let your mods sign in with Discord

The mod portal is a small web server that keeps your bot token. Moderators open Discord Server Builder, click **Sign in with Discord** and approve on Discord's page. They never see or need the bot token.

## What mods can do

The portal checks every request against the mod's **own Discord permissions** in that server. It looks them up through your bot each time.

| Who | What they get |
| --- | --- |
| Anyone with **Kick**, **Ban** or **Timeout Members** in a server the bot is in | Access to that server in the app |
| Kick Members | Kick |
| Ban Members | Ban, unban, ban list |
| Timeout Members | Timeout / end timeout |
| Manage Messages | Purge messages |
| Manage Channels | Lock / unlock, slowmode |
| Manage Nicknames | Change nicknames |
| Manage Roles | Add / remove roles below their own highest role |
| View Audit Log | Audit log tab |
| Any of the above | Warn members and see their case history; the Raid tab's recent joins list |

Bulk actions in the Raid tab need the same permission as one at a time (ban, kick or timeout), and the lockdown needs Manage Channels. Bans, kicks, timeouts and warnings mods make in the app are recorded in `#mod-cases` with their name, like the slash commands' ones. Bans and unbans mods make in the app DM the member the reason, like `/ban` and `/unban`. AutoMod, Backups and server logs are owner-only.

These rules always apply:

- Mods can only act on members **ranked below them**, the same rule Discord uses. They can never act on the server owner, the bot, or themselves.
- **Owner-only** (refused for mods): the Builder, wiping channels or roles, creating or deleting channels and roles, renaming the server, sending messages or DMs as the bot, pruning, and making the bot leave.
- Every action shows in the server's audit log as `<reason> — by <mod> (<id>) via mod portal`.
- To remove someone's access, take away their mod permissions in Discord. They lose access within 30 seconds.

The optional [slash commands](#6-add-slash-commands-optional) follow the same rules.

## Set it up (about 10 minutes)

Each bot owner runs **their own** portal, because it holds their bot's token. You don't need permission from anyone, and you never share your token. You'll need a free [GitHub](https://github.com) account and a free [Render](https://render.com) account.

### 1. Get your app's OAuth details

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and pick **your bot's application**.
2. Go to **OAuth2** and copy the **Client ID**.
3. Press **Reset Secret** and copy the **Client Secret**. Keep it private, like the bot token.

### 2. Get your own copy of the code

Render deploys from a GitHub repository you can access, so make a copy (a "fork") of this one in your own account:

1. Sign in to GitHub and open [Pixelplayz2215/discord-server-builder](https://github.com/Pixelplayz2215/discord-server-builder).
2. Click **Fork** (top right), then **Create fork**. You now have `<your-name>/discord-server-builder`.

When the portal gets fixes later, open your fork on GitHub and click **Sync fork**. Render redeploys your portal on its own.

*If you own this repository, skip this step and use it directly.*

### 3. Deploy the portal on Render

1. Sign up at Render with **GitHub**. When GitHub asks which repositories Render may access, pick your `discord-server-builder` fork.
2. In Render, go to **New → Blueprint** and pick that repository. Render reads `render.yaml` from it.
3. Fill in the three values it asks for:
   - `DISCORD_BOT_TOKEN`: your bot token.
   - `DISCORD_CLIENT_ID`: from step 1.
   - `DISCORD_CLIENT_SECRET`: from step 1.

   `SESSION_SECRET` is generated for you.
4. Press **Deploy Blueprint** (or **Apply**) and wait for the deploy to finish. Copy the service URL, for example `https://discord-mod-portal-abcd.onrender.com`.
5. Open that URL in a browser. You should see **"Mod portal is running"**.

<details>
<summary>No GitHub account? Deploy straight from this public repo instead</summary>

In Render, go to **New → Web Service → Public Git Repository**, paste `https://github.com/Pixelplayz2215/discord-server-builder` and use these settings:

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Build command | `npm ci --omit=dev` |
| Start command | `node server/index.js` |
| Health check path | `/health` |
| Instance type | Free |

Then add these environment variables:

- `NODE_VERSION`: `22`
- `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`: from step 1.
- `SESSION_SECRET`: a random password, at least 32 characters long. Use a password generator.

Render won't redeploy this kind of service on its own. To pick up portal fixes later, press **Manual Deploy → Deploy latest commit**.

</details>

### 4. Allow the sign-in redirect

In the Developer Portal, go to **OAuth2 → Redirects** and add the URL below (your Render URL plus `/auth/callback`), then press **Save Changes**:

```
https://discord-mod-portal-abcd.onrender.com/auth/callback
```

### 5. Give your mods the app

Mods download the regular app from the [latest release](https://github.com/Pixelplayz2215/discord-server-builder/releases/latest). They choose **Sign in with Discord** on Bots & setup and paste **your** portal URL, then see every server your bot is in where they are a mod.

To save them the pasting, you can build a private `mod-view` exe with your address already filled in. In your fork, create `mod-view.json` containing `{ "portalUrl": "https://your-mod-portal.onrender.com" }`. Then run `npm install` and `npm run dist:mod` on a Windows PC with Node.js installed. You'll find it at `dist/mod-view.exe`. `mod-view.json` is ignored by git, so your address stays private. Share the exe with your mods directly.

### 6. Add slash commands (optional)

Mods who don't use the app can moderate right in Discord. Your portal answers these commands:

| Command | Needs | What it does |
| --- | --- | --- |
| `/warn member reason` | Any mod permission | DMs the member the reason and records a warning |
| `/timeout member duration [reason]` | Timeout Members | Times them out, from 60 seconds to 1 week |
| `/untimeout member [reason]` | Timeout Members | Ends a timeout |
| `/kick member [reason] [delete_messages]` | Kick Members | DMs them, then kicks. `delete_messages` also needs Manage Messages |
| `/ban member [reason] [delete_messages]` | Ban Members | DMs them, then bans. Works with a pasted user ID too. Deleting more than the past 7 days also needs Manage Messages |
| `/unban user [reason]` | Ban Members | Lifts a ban and DMs them, if Discord lets the bot reach them (they need to share a server with it) |
| `/cases member` | Any mod permission | Shows their warnings and moderation history |
| `/purge count [reason]` | Manage Messages | Deletes up to 500 recent messages in the channel |
| `/lock`, `/unlock [channel] [reason]` | Manage Channels | Stops members sending messages, or lets them again. The bot tells everyone in the channel, with the reason |
| `/slowmode interval [channel]` | Manage Channels | Sets slowmode, from off to 6 hours |
| `/poll message emoji1 option1 emoji2 option2 [emoji3 option3] [emoji4 option4]` | Anyone who can post polls in the channel | Posts a poll members vote on by reacting. The emoji boxes suggest the server's own emojis and standard ones as you type |
| `/announce text [title] [ping] [field1_title field1_text] [field2_title field2_text] [side_by_side]` | Manage Messages | Posts an announcement card here, like one from the app's Announcements page |
| `/giveaway prize ends_in [winners] [text] [emoji] [role] [ping] [fields…] [side_by_side]` | Manage Messages | Starts a giveaway here, "Ran by" whoever ran it. `ends_in` is how long members can enter, like `30m`, `2h`, `1d 12h` or `1w` (up to 60 days). Needs Run 24/7 for the server |
| `/rank [member]` | Everyone | Shows your level, XP to the next level and rank, or another member's. Needs Run 24/7 and Level up on for the server |
| `/leaderboard` | Everyone | Shows the 10 members with the most XP, and your own place |
| `/translate text language [reply_to]` | Everyone | Posts what you typed (in any language) in the language you pick, under your name. `reply_to` is a message link in the same channel to reply to. Uses the owner's DeepL key with Run 24/7 and Auto-translate on, otherwise Google's free translator |
| Right-click a message → **Apps** → **Reply in their language** | Everyone | Opens a box to type a reply in any language; it's posted as a reply, in the language of the message you picked |
| `/reactionroles message emoji1 role1 [text1] … [emoji8 role8 text8]` | Manage Roles | Posts reaction roles here, up to 8 roles. Only roles below your own highest role and the bot's. Needs Run 24/7 for the server |

- **Community commands.** `/announce`, `/giveaway` and `/reactionroles` post the same cards as the app, kept simple (no link buttons or author pictures). Pinging @everyone, or a role members can't mention, needs Mention Everyone. Command boxes are one line, so type `\n` for a new line. Giveaways and reaction roles made this way are handed to 24/7 (section 9), which draws the winners and hands out the roles around the clock, and they show up on the app's **Giveaways** and **Reaction roles** pages, where they can be changed like any other. Without 24/7 on for the server, the command says so and posts nothing. The bot needs View Channel, Send Messages, Embed Links, Add Reactions and Read Message History in the channel, and Manage Roles with its role above the roles it hands out.
- **Translations.** `/translate` and **Reply in their language** are for everyone. The bot needs View Channel, Send Messages and Embed Links in the channel, and Read Message History to reply to a message. Automatic translation of every message (the app's **Auto-translate** page) runs on the portal with Run 24/7 on.
- **Polls.** `/poll` is for everyone, not just mods: anyone with Send Messages and Create Polls in the channel can use it. The bot needs View Channel, Send Messages, Embed Links, Add Reactions and Read Message History there. The bars under each answer fill in while the app is open or in the tray (on the bot owner's PC), and the poll shows up on the app's **Polls** page, where it can be ended.

- **Cases.** Warnings, timeouts, kicks, bans and unbans are recorded as numbered cases in a private `#mod-cases` channel. The bot creates it the first time. Only roles with Kick, Ban or Timeout permission can read it, and only the bot posts there. Don't rename it. `/cases` reads it back.
- **Deleting their messages.** `/kick` and `/ban` can delete the member's messages from the past hour up to all time, in every channel. Discord deletes up to 7 days with a ban by itself; the bot finds and deletes the rest with Discord's server search. That needs Read Message History, Manage Messages and the Message Content Intent. Messages over 14 days old can only be deleted one at a time, so a long history can take a while. The reply updates when it's done (within 15 minutes; after that, the outcome is in Render's logs). A redeploy or restart of the portal stops it.
- **Public bans.** With **Public bans** on in the app (**Safety → Moderation**), `/ban` and bans mods make in the app are also posted in the channel the owner picked, for everyone, with the member and the reason but not the mod. The app keeps that channel in `#mod-cases`' topic, so the portal reads it from Discord and needs nothing else. The `/ban` reply says where it was posted.
- **Same rules as the app.** Each command checks the mod's own Discord permissions and rank, and shows in the audit log as `<reason> — by <mod> (<id>) via /<command>`. Replies are only visible to the mod who ran the command.
- **Who sees them.** Discord only shows each command to members with the permission it needs (Manage Messages for `/announce` and `/giveaway`, Manage Roles for `/reactionroles`), and `/poll` to everyone. To change that, go to **Server Settings → Integrations → your bot**.

**Turn them on:** on the app's **Home** page, under **Give your mods & admins access**, paste your portal address, pick your bot in **Add slash commands** and press **Turn on**. The app points your bot's **Interactions Endpoint URL** at `<your portal>/interactions` and adds the commands. Discord checks the portal answers for your bot before it saves anything. **Turn off** removes them again.

> ⚠️ While this is on, Discord sends **all** of the bot's slash commands and buttons to your portal. If the bot also runs its own commands from other code, those stop working until you turn this off.

If your portal was set up before slash commands existed, update it first: open your fork on GitHub and press **Sync fork**, then wait for Render to finish deploying.

### 7. Tickets (optional)

With slash commands on, your portal also answers the buttons of the app's **Tickets** panels, so members can open, claim and close tickets around the clock, even when the app is closed. Set up the panels in the app (**Community → Tickets**).

- **Transcripts.** When a ticket closes, the portal saves the conversation as a web page attached to a message in your ticket log channel. That message's **View transcript** button opens it at `<your portal>/transcripts/…`. The link is signed, so only links the bot made work, and the page can't run any scripts.
- **The transcript stays in Discord.** The portal doesn't store anything. If you change `SESSION_SECRET`, old **View transcript** buttons stop working, but the transcript file on each log message is still there to download.
- **Update first.** If your portal was set up before tickets existed, open your fork on GitHub, press **Sync fork**, and wait for Render to finish deploying.

### 8. Verify button (optional)

With slash commands on, your portal also answers the **Verify** button from the app's **Auto roles** page (**Community → Auto roles**), so members get their roles around the clock. The roles it gives are part of the button itself, so the portal stores nothing. If your portal was set up before auto roles existed, press **Sync fork** on your fork first. Roles on join still need the app open or in the tray.

### 9. Run 24/7 (optional)

With slash commands on, your portal can also run your community features around the clock, so they keep going when your PC is off: welcome & goodbye cards, auto roles, reaction roles, poll bars, server logs, server stats, scheduled announcements, giveaways and YouTube alerts.

1. **Update first.** If your portal was set up before 24/7 existed, open your fork on GitHub, press **Sync fork**, and wait for Render to finish deploying. Nothing else changes on Render.
2. **Turn it on.** In the app, go to Bots & setup → **Run 24/7** and press **Turn on 24/7**. The app checks your portal is up to date and runs this bot, saves each server's settings for it, and stops running those features itself.
3. **Keep setting things up in the app.** Changes you make are saved for the portal within a few seconds. The Bots & setup page shows whether the portal is running, when each server's settings were saved, any problems, and what the portal did for each server while the app was closed.

How it works:

- **#bot-settings.** Each server with something set up gets a private #bot-settings channel. Only the bot can see it (server admins can see it exists). The settings and pictures there are what the portal reads, and the settings are encrypted with a key made from your bot token, so nobody else can read them. Please leave the channel there; the bot needs Manage Channels to make it.
- **What it did.** The portal saves back what it did there too (votes, posts sent, videos seen, and running totals of the welcomes, roles, votes, announcements, giveaways, YouTube posts and log entries it handled), so a restart or deploy picks up where it left off. The app reads it every minute and shows it on its pages, and Bots & setup sums up what happened while the app was closed.
- **Staying awake.** While 24/7 is on, the portal visits its own `/health` page every 10 minutes so Render's free plan doesn't put it to sleep. That uses Render's free instance hours: 750 a month, enough for one service running all month. Other free services in the same Render workspace share those hours; if they run out, Render pauses your free services until the next month.
- **Still in the app.** Twitch alerts and automatic backups need the app running. **Send now**, **Give to existing members** and setting things up all work from the app as before.
- **Welcome cards.** The portal draws cards with the same code as the app. Fonts only Windows has (Segoe UI, Arial Black, Georgia, Impact, Comic Sans, Consolas) are drawn with Poppins there.
- **Turning it off.** Press **Turn off** on Bots & setup: the app keeps what the portal did and runs the features again itself.

### 10. Pixel's Sysbot (optional)

If you run a Pixel's Sysbot trade bot, your portal can stand in for it while its PC is off (a power cut, no internet):

1. In Render, open your portal's **Environment**, add `SYSBOT_BOT_TOKEN` with the **Sysbot's** bot token (not this portal's bot) and save. Render restarts the portal.
2. In Pixel's Sysbot, go to **Settings → Discord → 24/7 Portal Settings**, paste your portal's address and restart the Sysbot.

The Sysbot then checks in every 30 seconds. When the check-ins stop for 3 minutes, the portal posts the Sysbot's offline status report (with its role ping and STOP picture), marks its trade channels offline, and connects as the Sysbot's bot to answer `/status`, `/bot status`, `/ping`, `/help` and `/echo announce` (owner only); other commands say the trade bot is offline. When the Sysbot closes normally, the portal answers right away and the Sysbot posts its own report. It hands the bot back as soon as the Sysbot starts again.

- **Your other bot isn't affected.** The Sysbot's bot has its own token and connection; this portal's slash commands keep coming through `/interactions` as before.
- **Staying awake.** While it answers for the Sysbot, the portal visits its own `/health` every 10 minutes, like 24/7 does. It's the same service, so it uses no extra free hours.
- **After a portal restart** (an update on Render), it waits for one check-in before it answers for the Sysbot again.

### 11. More than one bot (optional)

One portal can run several of your bots, each with its own slash commands, ticket and Verify buttons, and 24/7, all on the same free Render service:

1. In Render, open your portal's **Environment** and add each extra bot's token: `DISCORD_BOT_TOKEN_2`, `DISCORD_BOT_TOKEN_3` and so on. Save, and Render restarts the portal.
2. In the app, pick that bot on Bots & setup, press **Turn on** under **Add slash commands** with the same portal address, then **Turn on 24/7** if you want it.

- **One address for all.** Every bot's Interactions Endpoint URL is the same `<your portal>/interactions`. The portal knows which bot each command is for, and checks Discord's signature with that bot's own key.
- **Each bot's settings stay its own.** 24/7 settings are in each server's #bot-settings channel, encrypted with that bot's token, and the app talks to each bot's 24/7 with requests signed with that bot's token.
- **Mod sign-in** (the app's **Sign in with Discord** and mod-view) works through the first bot, `DISCORD_BOT_TOKEN`, as before.
- **Free hours.** It's still one service, so it uses no extra Render hours. Each bot keeps its own connection to Discord, which fits easily in the free plan's memory.
- **One bot only?** Nothing changes: leave the extra variables out.

## Good to know

- **Free plan sleeps.** Render's free plan sleeps after 15 minutes without traffic, and the first request after that takes about a minute. Discord only waits 3 seconds for a slash command, so the first command after a quiet spell fails with "The application did not respond". With **Run 24/7** on, the portal keeps itself awake. Otherwise, point a free uptime monitor at `<your portal>/health` every 10 minutes (the free plan's 750 hours a month cover one service running all month), or upgrade the service to a paid instance.
- **Signing everyone out.** Sessions last 7 days. To sign everyone out at once, change `SESSION_SECRET` in Render and redeploy.
- **Your token.** The bot token only lives in Render's environment settings. It is not in the repo or the app.
- **Mod privacy.** The portal only learns a mod's Discord ID, name and avatar (the `identify` scope).
- **Other hosts.** The portal runs on any host with Node 20+. Set the same environment variables plus `PUBLIC_URL` (your https address) and start it with `node server/index.js`.
