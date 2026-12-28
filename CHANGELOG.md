# Changelog

What changed in each version of Discord Server Builder, newest first. Every version from 1.0.6 on also has its own page on [GitHub Releases](https://github.com/Pixelplayz2215/discord-server-builder/releases).

To release: add your changes as `- ` lines under **Unreleased**, then run `npm run release`. The script turns them into the new version's section and its release page.

## Unreleased

## 2.0.11 (2026-12-28)

- **Auto roles wait out a block too.** When Discord blocks the portal's internet address for a while, people who joined during it used to miss their auto roles. Now their roles are given once the block lifts, one member at a time, and the Auto roles page says how many are waiting. If the portal restarts during a block, use the button on that page that gives the roles to existing members.

## 2.0.10 (2026-12-28)

- **Welcomes and goodbyes wait out a block.** When Discord blocks the portal's internet address for a while, welcomes and goodbyes used to be lost. Now they're kept (up to 50 per server) and posted once the block lifts, with the member number from when they joined. The Welcome & goodbye page says how many are waiting. Someone who leaves before their welcome went out isn't welcomed. A redeploy or restart of the portal during a block still loses the ones waiting.

## 2.0.9 (2026-12-20)

- **Delete their messages when you kick or ban.** `/kick`, `/ban` and the app's Kick and Ban windows (bulk ones too) now let you pick how far back to delete the member's messages: from the past hour up to the past month, year or all time. Kicks couldn't delete any before, and bans stopped at 7 days. Discord only allows messages over 14 days old to be deleted one at a time, so long histories take a while. Mods need Manage Messages for this, except for up to 7 days with a ban. To get the new option on `/kick` and `/ban`, open Bots & setup and press Turn on again under slash commands.

## 2.0.8 (2026-12-14)

- **The bot no longer gets stuck on "Connecting…".** When Discord accepted the bot's live connection but didn't answer, nothing ever gave up, so the bot could stay on Connecting forever and welcome cards, goodbyes, logs and reaction roles stopped. Each settings save also restarted a connection that was still starting, which could keep it from ever getting in. Now an attempt is given up after 15 seconds (opening) or a minute (getting in) and tried again, saving settings leaves a connection that's starting alone, and Render's logs say "Gateway: connected." or why it closed.

## 2.0.7 (2026-12-13)

- **Welcome and goodbye cards, revamped.** Cards are now drawn at twice the size with sharper avatars, so they stay crisp when opened in Discord. There are 17 quick styles (new: Glass, Aurora, Party, Ocean, Neon, Synthwave, Royal, Forest, Lava, Noir, Sakura and Frost), shown as real previews of your card. New options on the Style tab: decorations (soft glow, glass panel, shapes, sparkles, confetti, waves, retro grid), an avatar frame (solid, gradient, glowing or none), an accent colour, a line under the big text, the avatar on the right, and a gradient that spreads from the centre. Cards you already made keep their look until you pick a new style. Press Sync fork on GitHub so the portal draws the new styles for 24/7.

- **Welcome and goodbye cards (and everything else that listens to your servers) come back after a block.** The bot's live connection to Discord used to try again every 5 seconds forever when it dropped. While Discord was blocking the portal's address, that meant it never got back on, so no joins, leaves or reactions reached it, and the constant knocking kept the block going. Now it waits longer after each failed try (up to 5 minutes), waits out a block entirely, and the bot's status says what's happening. Press Sync fork on GitHub to update your portal.

## 2.0.6 (2026-12-12)

- **Clearer, shorter "rate limited" problems.** When Discord blocks a whole internet address for a while (on Render's free plan this is usually caused by other apps sharing the portal's address), the portal used to retry every request several times a second, which made the block last longer, and every feature showed "Rate limited repeatedly by Discord". Now it stops asking Discord, for every bot on the portal, until the block lifts. It says what's going on, writes a line about it in Render's logs, and carries on by itself afterwards. Press Sync fork on GitHub to update your portal.

## 2.0.5 (2026-12-07)

- **Translations show what was typed.** Messages posted with `/translate` and **Reply in their language** now show the original text above the translation (**Original** and **Translated**), so everyone else in the channel can follow along. Press Sync fork on GitHub to update your portal.

## 2.0.4 (2026-12-07)

- **Auto-translate.** A new Community page (off until you turn it on). When someone writes in another language, the bot replies under their message with the translation into English, or a language you pick from 25, and says which language it was in ("translated from Spanish"). Nobody is pinged. It works in every channel the bot can see, private ticket channels included, and you can leave channels out. Short messages, bots, links and emoji are skipped, and each server gets at most 30 translations a minute. It uses Google's free translator; for better translations add a free DeepL API key on the page (Google takes over if DeepL's monthly characters run out). **Try it** shows a translation on the page. Needs the Message Content Intent. Runs while the app is open or in the tray, or on your mod portal with Run 24/7 (press Sync fork on GitHub first).
- **`/translate`.** Type a message in any language and pick a language, and the bot posts it in that language under your name, optionally as a reply to a message (paste its link). For everyone. Press **Turn on** under Add slash commands on the Home page again to add it, and Sync fork your portal.
- **Reply in their language.** Right-click someone's message → Apps → **Reply in their language**, type your reply in any language, and it's posted as a reply in the language their message was in.

## 2.0.3 (2026-12-06)

- **Connect Instagram without a business portfolio.** New Meta apps only offer Unified login (which needs a business portfolio) or Facebook login, so the app now also accepts a **Facebook Page token**: link your Instagram account to a Facebook Page, make a token for your Meta app in Graph API Explorer, extend it, and paste it. The app finds your Instagram account through the Page and keeps the Page's own token, which doesn't run out. A token that would run out within the hour, or a Page with no Instagram linked, is explained. **Connect** on Social alerts → Accounts now opens on this way, with the steps, and keeps Unified login tokens and Log in with Instagram (for older Meta apps) as the other tabs.

## 2.0.2 (2026-12-06)

- **Role mentions fix themselves.** Writing a role like a member, <@ID> instead of <@&ID>, showed as raw text in Discord and as @member in the preview. When you save an announcement, giveaway, welcome message, poll, reaction role message, ticket panel, Level up message or social alert, a <@ID> that belongs to one of the server's roles is now saved as that role, and the announcement preview shows it as the role straight away. Roles in the text still don't ping anyone; only the Ping option does.

## 2.0.1 (2026-12-06)

- **Log in with Instagram.** If Meta won't generate an Instagram token for you (for example, because your business portfolio is restricted), connect your account with **Log in with Instagram** on Social alerts → Accounts instead. It needs no business portfolio: paste your Meta app's Instagram app ID and secret once, add the redirect address the app shows in Meta, and log in to Instagram in your browser. The app gets the token itself and renews it every week. The steps in the app were rewritten for both ways of connecting. Instagram sends you back through your mod portal, so press Sync fork on GitHub first; with an older portal, paste the address your browser ends up on instead.
- **Server icons show everywhere again.** The server switcher at the top of the sidebar, the dashboard header, the page breadcrumb and Ctrl+K showed a broken image instead of the server's icon, because they asked Discord for icon sizes it doesn't serve. Every icon now asks for a size Discord has, and if an icon still can't load, the server's initials show instead.

## 2.0.0 (2026-12-06)

- **Version 2.0: a new look and a new way around the app.** Every screen was redesigned. The look is calmer, with flat panels, Inter text and Space Grotesk for headings and big numbers, and each Community feature has its own colour. Your settings carry over: if you were on the v1 defaults you move to the new **Studio** theme (Pixelplayz is still there in Settings), and the size, text size and anything else you changed stay as they are.
- **Pick a server once.** A new sidebar replaces the icon rail. The switcher at the top lists every bot with its servers. Once you pick one, the whole sidebar is about that server: its pages, then the Community features, each with a dot showing whether it's on (or needs a look). The app opens on the server you used last.
- **Server dashboard.** Each server now opens on a dashboard: a big tile with the server's members, how many are online and whether it runs 24/7, then a tile per Community feature in its colour showing whether it's on and what it's doing (members with XP, scheduled announcements, running giveaways, open polls, alerts…). Anything that needs a look is listed at the top, and the server's own pages are a click away.
- **Ctrl+K.** Press Ctrl+K (or click the search box in the title bar) to jump to any page, Community feature, server, bot or setting, or switch theme, by typing.
- **Community pages show one server.** Each feature's page shows the current server's settings (no more cards for every server), with a summary at the top, and anything new is set up in that server. Features that are off show what they do with a live example and one button to start.
- **Members, Safety, Channels, Roles & info and Logs** have a compact header with the server's numbers, and the sidebar is their tab bar. Members is a proper table with filters (people, bots, timed out), checkboxes that are always there, and a detail panel. Channels fold by category, roles show how many members have them, the audit log is grouped by day with filters, and raid tools, AutoMod and backups were rebuilt too.
- **The builder is a 3-step flow:** pick a template, edit roles and channels, then review and build. The review lists what will be created or deleted and warns about anything that could go wrong, and the build shows its progress on the page so you can keep using the app.
- **Bots & setup** (the old Home page) shows your bots as cards with their servers, members and 24/7 state, with adding a bot and moderator sign-in side by side, and the mod portal guide as one card with tabs. **Settings** has a section list and a live preview of the app as you change the theme, colours, font or size. There's a new light theme, **Paper**.

- **Level up.** A new page under Community. Members earn XP by chatting and get a new role as they level up: by default at Level 1, 10, 20 and so on up to 200. Each level role has its own name and colour, and can show its members as their own group in the member list. Members keep only their newest level role, unless you choose to let them keep them all. XP counts at most once a minute per member, so spamming doesn't help: about 5 messages reach Level 1, 3,000 reach Level 100 and 11,000 reach Level 200 (or half or double that at the Slow and Fast paces). Level-ups can be posted where the member chatted, in a channel you pick, or not at all, with your own message, and only for new level roles if you like. You can also pick channels that don't count. It stays off until you turn it on for a server. Saving makes the level roles in Discord for you, highest level on top, and keeps their names and colours up to date.
- **Count past messages.** When you turn Level up on, the bot can read the server's message history (every channel and thread it can see, as far back as you choose) and give members who've been chatting a while the XP and level role they would have earned, without posting any level-ups. It's also a button on the Level up page, and can be stopped any time.
- **/rank and /leaderboard.** Anyone can check their level, XP and rank, or another member's, and see the top 10 chatters. With **Run 24/7** on, your mod portal counts XP around the clock and answers these commands; press Sync fork on GitHub to get it. Without 24/7, XP is counted while the app is open or in the tray, and the Level up page shows the leaderboard.

## 1.2.23 (2026-11-17)

- **24/7 works again after you reset a bot's token.** The portal turned down a server's 24/7 settings with "These 24/7 settings were saved with a different bot token", even right after the app saved them again with the new token. Turning 24/7 off and on didn't help. The real problem was the portal's own record of what it had already done, which was still locked with the old token. The portal now starts that record fresh instead of turning the settings down. You'll get this after you press Sync fork on GitHub and Render finishes deploying.

- **Clearer error when the mod portal's bot token stops working.** Signing in as a moderator showed "Invalid bot token (401 Unauthorized)", which looked like a problem with your sign-in or the app. It actually means the portal's own bot token was reset in the Discord Developer Portal. The app now says so and tells the server owner to copy the bot's current token into DISCORD_BOT_TOKEN on Render. After you press Sync fork on GitHub, the portal says this too and writes it in its Render logs.

## 1.2.22 (2026-11-11)

- **The app always fits its window.** Something too wide could make the whole app wider than the window, so the right side, including the title bar, was cut off and stayed that way when you resized the window. That happened on the Social alerts page. The app now always matches the window's width, and every page was checked at narrow sizes, including with a bigger UI scale and text size:
  - Long names, channels, errors and choices in drop-downs end with "…" in their own box.
  - Card grids drop a column before they get cramped. The server header puts its buttons on their own line, and the server tabs fit without scrolling sideways.
  - The member list keeps names readable, and the Moderation, Raid tools, Channels and Backups side cards move under their lists when there isn't room for both.
  - Social alerts show the full name with "when they…" on its own line.
  - Also fixed: oversized lock and "Text only" icons, a role name running over the next chip, and the eye button covering the bot token field.
- The word "null" no longer shows up in the server stats preview, under the picture button in the announcement and giveaway editors, or in the welcome preview when the message is empty.
- **Clearer Instagram errors.** When Meta blocks API access for your Meta app ("API access blocked", often after a brand-new developer account is flagged), the Instagram alert now says so and tells you to check developers.facebook.com, instead of suggesting a missing permission. While Meta keeps turning the token down, the alert checks every 30 minutes instead of every 5, and goes back to every 5 once it works. Posts missed in the meantime (up to 2 days old) are still posted.
- Instagram profile pictures now show next to connected accounts on the Social page.

## 1.2.21 (2026-11-10)

- **Instagram tokens from Unified login work.** New Meta apps only offer **API setup with Unified login**, and its token starts with EAA like a Facebook token. The app used to turn that token down ("That's a Facebook token"). It now accepts it and reads your posts through it. This token doesn't run out, so there's nothing to renew. If it was made for several Instagram accounts, they're all connected at once. The steps on the Social page now include creating the configuration in **1. Configure your app**, which Meta needs before **Generate token** works. Older Instagram login tokens (starting with IG) still work as before.

## 1.2.20 (2026-11-10)

- **Instagram steps match Meta's dashboard.** The steps for connecting Instagram on the Social page now say where the token is today: **Use cases → Customize → API setup with Unified login**. They also say that Meta needs a free business portfolio first (just a name and an email, no verification), and that a brand-new Facebook account has to wait about an hour before it can make one.

## 1.2.19 (2026-11-10)

- **TikTok and Instagram alerts.** Social alerts can now post when a TikTok account posts a video, or when your Instagram account posts a photo, carousel or reel. Like YouTube and Twitch, each alert has its own channel, ping and message, with {name}, {title} (the caption) and {url}. Each post also comes with a card showing the caption and the cover picture, since Discord doesn't preview TikTok and Instagram links well. **TikTok** needs no login: paste any public account (tiktok.com/@name), and it's checked every 10 minutes. **Instagram** only lets apps see accounts that connect to them, so it works for your own accounts. On the Social page, **Connect your Instagram account** walks you through making a free token in Meta for Developers (your account needs to be a free Creator or Business account). The app renews the token every week, so you paste it once. Stories aren't announced. Both are checked by the app while it's open or in the tray, also when Run 24/7 is on.

## 1.2.18 (2026-11-10)

- **Duplicate announcements.** Each announcement now has a **Duplicate** button, for sending the same message to another server or channel without typing it again. It opens a copy where you pick the server. There, the same-named channel and ping role are picked for you, and channel links in the text are switched to that server's channels with the same names. A link with no match is pointed out under the preview. Pictures and the schedule come along too. A one-off time that has already passed is turned off.
- Moving an announcement that hasn't been sent to another server in **Edit** now moves it, instead of leaving a copy behind in the first server.
- **Channel links show their names in the announcement preview.** A channel link like `<#123…>` in an announcement's text used to show as "#channel" in the preview. It now shows the channel's real name (#general), the way Discord will. The card's **Text** box also says how to link a channel.

## 1.2.17 (2026-11-05)

- **Updates retry by themselves.** When GitHub fails for a moment (like the "Download failed (HTTP 504)" right after a release), the connection drops or a download stalls, **Reload to update** now tries again on its own, up to 4 times, waiting a little longer each time. The update window shows the try it's on. A download that arrives cut short is caught and downloaded again instead of being installed. This starts working once you're on this version, since your current copy runs its own updater.

## 1.2.16 (2026-11-05)

- **Reasons for unbans, and DMs for bans and unbans from the app.** **Unban** in the app now opens a window with a **Reason** box, like Ban and Kick, instead of always writing "Unbanned in Discord Server Builder". The reason goes in the audit log and `#mod-cases`. Unbanned members now get a DM saying they can join again, with the reason, whether you unban in the app or with `/unban`. Banning someone in the app now DMs them the reason first, like `/ban` already did (bulk bans from the Raid tools don't). Discord only lets a bot DM people who share a server with it, so someone who was only in your server usually can't be told about an unban. When a DM doesn't arrive, the app and the command say so. Update your mod portal with **Sync fork** for `/unban` and for your mods' bans and unbans.

## 1.2.15 (2026-11-05)

- **No more empty boxes on welcome cards.** Names written with "fancy text" letters (𝓢𝓹𝓲𝓭𝓮𝓻, ｆａｎｃｙ, ᴘɪxᴇʟ, 🅿🅸🆇) used to come out as rows of □ on cards your mod portal drew, because its font only has plain letters. Cards now write them in plain letters (Spiderblock). Anything the card still can't draw is left out, along with decorations that would run into the line below (꧁ ꧂) and "zalgo" piles of accent marks. If a name's letters can't be drawn at all, for example a script the portal has no font for, the card uses the member's username. Long names are cut without breaking an emoji in half.
- **Emoji on cards look like Discord's.** Emoji in names and card text are now drawn in Twemoji, the style Discord uses, both in the app and on the mod portal. Before, the portal had no emoji font of its own. Update it with **Sync fork**.
- **Private or public bans.** A new **Who sees bans** switch in **Safety → Moderation** chooses between **Private bans** (as before: only the mod who banned and the mods who can read `#mod-cases` see it) and **Public bans**, where each ban is also posted in a channel you pick, for everyone to see, with the member's name, picture and the reason. Who banned them isn't shown. **Create #public-execution** makes a channel everyone can read but only the bot posts in. It covers bans made in the app, by mods signed in through your mod portal and with `/ban`, and `/ban` tells the mod where it was posted. Bulk bans from the Raid tools and bans made in Discord itself stay private. The ban window says when bans are public. The switch is kept in `#mod-cases`' topic, so your mod portal follows it without 24/7 (update it with **Sync fork**).

## 1.2.14 (2026-11-04)

- **GitHub alerts.** Social alerts can now post when you publish a release or make a new repo on GitHub, with your own message and an optional ping, like YouTube and Twitch alerts. Paste a repo's link to post its releases, or your profile's (github.com/you) to post releases from any of your public repos, and new repos when you make one or make one public. Pick **New releases**, **New repos** or both; each has its own message. GitHub's links show their preview in Discord. There's nothing to log in to and no key to add, though private repos can't be watched. Checks run every 5 minutes, and with **Run 24/7** on your mod portal does them around the clock (update it with **Sync fork**; until then the app checks).

## 1.2.13 (2026-11-04)

- **@Verified shows on each channel.** Lock behind Verify now also adds the verified role to every channel members can see, with View Channel ✓. Each channel's permissions screen then shows who can see it, as if you'd done it by hand. Before, the role could see channels through its own role settings only, so the channel screens didn't show it. Private channels stay as they are.
- **Update lock.** A server that's locked behind Verify now has **Update lock…** next to **Unlock**. It changes which channels stay open to everyone, and covers channels made since you locked. The channels open now start ticked, and nobody is given the role. **Unlock** still puts everything back as it was before the first lock.

## 1.2.12 (2026-11-04)

- **Permission changes in server logs.** Server logs now post when a channel's or category's permissions change, and when a role's permissions change, saying what changed for each role or member (✅ allowed, ❌ denied, ➖ back to default) and who did it. So locking behind Verify shows up channel by channel, and so do permission edits made in Discord.
- **Lock behind Verify, easier to use.**
  - The list of channels to keep open now shows every kind of channel (text, announcement, voice, stage, forum and media) with its icon, under its category.
  - Ticking channels updates the list of changes right away, and the **Lock the server** button stays clickable while you choose.
  - The Verify channel now stays visible to verified members unless you choose to hide it, since it's often your rules channel, and the window says so.
  - If your auto roles give new members a role that can already see channels, the window warns you, since they'd skip the Verify button.
  - A blank line that showed "null" is gone.

## 1.2.11 (2026-11-04)

- **Previews show Discord's formatting.** The previews on Announcements, Giveaways, Reaction roles, Polls, Tickets, the Verify button and Welcome & goodbye now show text the way Discord does: `#`, `##` and `###` headings, `-#` small text, `>` quotes, lists, code blocks, *italics*, __underline__, ~~strikethrough~~, spoilers, links, role and channel mentions, server emojis and timestamps. Before, only **bold** and `code` showed, so a `# Rules` heading looked like plain text.
- **Lock behind Verify.** On the Auto roles page, one button sets up a Verify button's permissions instead of changing every channel by hand. @everyone stops seeing your channels except the Verify channel (and any you keep open, like #rules), and the role the button gives sees everything @everyone could see before. Channels that let @everyone in by name let that role in instead, private channels stay private, and the Verify channel can disappear once members verify. Bots whose roles relied on @everyone get View Channels on their own role, so they keep working. You can give the role to everyone already in the server first, so nobody's locked out. It shows exactly what will change before doing anything, makes a backup first, and **Unlock** puts it back.

## 1.2.10 (2026-11-04)

- **Several bots on one portal.** Your mod portal can now run more than one of your bots, each with its own slash commands, buttons and 24/7, on the same free Render service. On Render, add each extra bot's token as `DISCORD_BOT_TOKEN_2`, `DISCORD_BOT_TOKEN_3` and so on, then turn on that bot's slash commands and 24/7 on the Home page with the same portal address. With one bot, nothing changes. Mods still sign in through the first bot. Update your portal with **Sync fork** first.

## 1.2.9 (2026-11-03)

- **Pixel's Sysbot stand-in.** Optional: with `SYSBOT_BOT_TOKEN` set, the portal posts a Pixel's Sysbot trade bot's offline status report when its PC stops checking in (a power cut, no internet) and answers its basic commands until it's back. See the mod portal guide, step 10.
- **Fixed: deleted messages showed as "sent before the bot started watching".** Server logs now remember bots' and webhooks' posts too, so deleting one logs who posted it and its text (or its card's title), marked as a bot. They also remember the last 50 messages in each channel when the bot connects, so a message posted before the app or your portal restarted is still known when it's deleted. Bots' own edits still aren't logged, since bots edit their posts all the time.

## 1.2.8 (2026-11-03)

- **/announce, /giveaway and /reactionroles.** Staff can post announcements, giveaways and reaction roles right from Discord, in the same formats as the app, kept simple (no link buttons or author pictures). `/announce` posts a card with a title, text, a ping and two fields (side by side or not). `/giveaway` takes the prize, how long members can enter (like `2h` or `1d 12h`), how many win, text, the entry emoji (server emojis too), a role needed to win, a ping and two fields, and says who ran it. `/reactionroles` takes a message and up to 8 emoji and role pairs, each with its own text. Giveaways and reaction roles made this way need **Run 24/7** for the server: your portal draws the winners and hands out the roles around the clock, and they show up on the Giveaways and Reaction roles pages. `/poll` already works this way. Update your portal with **Sync fork**, then press **Turn on** under **Add slash commands** on the Home page again to add the new commands.

## 1.2.7 (2026-11-02)

- **More on giveaway cards.** A giveaway can say who runs it: **Ran by** shows at the top of the card, with a small round picture if you give a link. Like announcements, the card can also have fields (each side by side or full width), a small picture at the top right and a footer. All of them stay on the card after the winners are picked.
- **Fixed:** a giveaway with no text started its card with an empty line.

## 1.2.6 (2026-11-02)

- **Giveaways.** A new Giveaways page (on the Community page) posts a prize with a live preview: your text, a picture, a colour and an optional ping. Pick how many win, the date and time members can **enter by**, and if you like a role members need to win. Post it now or schedule it. Members enter by reacting with 🎉, or any emoji you pick (your server's own included), and at the enter-by time the bot picks the winners at random from them, pings them in a reply and lists them on the post. Bots, members who have left and members without the role can't win. The page shows how many have entered so far, **End now** picks the winners early, and **Pick again** replaces a winner (say, one who never claimed the prize) with someone who hasn't won it yet. Giveaways run while the app is open or in the tray, or around the clock with **Run 24/7** once your portal is updated with **Sync fork** (until then, the app runs them).

## 1.2.5 (2026-11-01)

- **"While the app was closed" is easy to find.** What your mod portal did while the app was closed now shows in a card at the top of the Home page, under Your bots, instead of in small print at the bottom of the **Run 24/7** card. It says how long the app was closed, whether the portal kept your bot online the whole time, and what it did in each server. A quiet night says exactly what wasn't needed instead of "nothing happened". Press **Got it** to put it away.
- **The time away is right after a shutdown.** When Windows shuts down or restarts with the app still open, the card now counts from then, not from the last time something happened.

## 1.2.4 (2026-10-31)

- **Copy user ID on bans and kicks.** Each row in Safety → Moderation's Bans and Kicks lists has a **Copy user ID** button, handy for looking someone up or banning them in another server.

## 1.2.3 (2026-10-31)

- **Select several at once.** Channels, roles and members each have a **Select** button. Pick channels and categories to lock, unlock, set slowmode on, move to another category, clone (with their settings and permissions; a category is copied with the channels picked in it) or delete. Pick roles to clone or delete. Pick members, or all that match a search, to give or take a role, time out, kick or ban. Deleting 5 or more asks you to type "delete" first.
- **Delete is at the top.** A channel's **Delete** button now sits next to its name, so you don't have to scroll down for it.

## 1.2.2 (2026-10-31)

- **New versions show up sooner.** The background check now looks every 2 minutes, at GitHub's release page instead of its API (whose answers could be a minute old, and which limits how often it's asked), so the "new version" popup appears within about 2 minutes of a release.
- **Pages stop flickering.** Social alerts, Announcements, Polls and Server stats no longer redraw every minute when nothing changed, and when something does change, the page updates in place instead of fading in again as if it had reloaded.

## 1.2.1 (2026-10-31)

- **What 24/7 did while you were away.** When you open the app, the Home page's **Run 24/7** card shows what your mod portal did for each server while the app was closed: welcomes, goodbyes, members given auto roles, reaction roles, votes, announcements, YouTube posts and log entries. Update your portal with **Sync fork** to start counting.
- **Scheduled announcements on time.** They now go out within a few seconds of their time, instead of up to 30 seconds late, from the app and from your portal.
- **Bots and Users counters keep up.** When a bot joins or leaves, the Bots and Users counters change at the next update instead of up to half an hour later, and a new bot is no longer counted as a user in the meantime. Counters also update about a minute after anyone joins or leaves, though Discord still lets each counter channel be renamed only about once every 5 minutes.

## 1.2.0 (2026-10-31)

- **Safer connection library.** The library the bot uses to stay connected to Discord (ws) is updated to fix two security advisories.
- **Run 24/7.** Your mod portal can now run welcome & goodbye cards, auto roles, reaction roles, polls, server logs, server stats, scheduled announcements and YouTube alerts around the clock, so they keep going when your PC is off. Turn it on from the Home page (**Run 24/7**, under slash commands) in one click; there's nothing new to set up on Render beyond **Sync fork**. Each server gets a private #bot-settings channel where the app keeps the settings for the portal, encrypted with your bot token. While 24/7 is on, the portal keeps itself awake on Render's free plan (one service fits in the free hours), and the app shows what it did: votes, posts sent and any problems. Twitch alerts and automatic backups still run in the app.
- **Auto roles.** A new Auto roles page (on the Community page) gives roles to everyone who joins, right away or after a wait you pick (1 minute to 1 hour), with separate roles for bots if you like. If your server uses Discord's rules screening, the roles wait until the member accepts the rules. **Give to existing members** hands the roles to everyone who joined before. Needs the Server Members Intent; works while the app is open or in the tray.
- **Verify button.** Post a message with a Verify button (your title, text, colour, label, emoji and button colour) in any channel. Members who press it get the roles you picked, up to 4, and only they see the reply. With slash commands on, your mod portal answers it around the clock (update it first with **Sync fork**); otherwise the app does while it runs.
- **Announcements.** A new Announcements page builds a message with a live preview: text with an optional @everyone, @here or role ping, a card with a title, link, author, picture (from your PC or a link), thumbnail, fields, footer and colour, and up to 5 link buttons. Send it now, or schedule it for a date and time, once or every day, week or month. Edit a sent announcement and update it in Discord in place. Scheduled posts go out while the app is open or in the tray; one missed by less than an hour still goes out when the app starts, and an older one is marked missed so you can send it yourself.

## 1.1.1 (2026-10-30)

- **Kicks show up.** Safety → Moderation now has **Bans** and **Kicks**: kicks come from Discord's audit log (kept for 45 days) with who kicked them (the real moderator, also for `/kick` and the mod portal), the reason, when, and a button to ban them if they come back.
- **Kicks in server logs.** A kick is now logged as **Member kicked** with who did it and why, instead of "Member left". **Member banned** shows who banned and why too, and a ban is no longer also logged as a leave.

## 1.1.0 (2026-10-30)

- **Server stats.** A new Server stats page (on the Community page) shows live counts as channels at the top of your server: members, users, bots, channels and roles. Name each counter however you like (put {count} where the number goes), show numbers in full or short (1.2K), and turn counters on or off. They're voice channels members can see but not join, and the bot updates them about every 5 minutes while the app is open or in the tray, which is as often as Discord lets a bot rename a channel. Users and Bots need the Server Members Intent.
- **New versions are noticed right away.** The app now checks GitHub every few minutes while it runs, in the tray too, instead of only when it starts. A small popup says when a new version is out, and clicking it opens the usual update screen. In the tray, a Windows notification and an **Update to…** item in the tray menu do the same.

## 1.0.10 (2026-10-30)

- **Tickets.** A new Tickets page posts a panel with your own text and an "open a ticket" button. Pressing it gives the member a private channel that only they, your support roles and admins can see, with your own message asking what they need. Staff press **Claim** to take the ticket, and **Close** asks for a reason, saves the whole conversation (images included) as a transcript in a private ticket log channel with a **View transcript** link, and deletes the channel. Open tickets and every transcript are listed in the app too. With slash commands on, your mod portal answers the buttons around the clock (update it first with **Sync fork**); otherwise the app does while it runs.
- **A tidier app.** Welcome & goodbye, Reaction roles, Tickets, Polls and Social alerts now share one **Community** button in the left rail, with a menu inside. A server's tabs are grouped so they fit without scrolling: **Safety** holds Moderation, Raid tools and AutoMod, and **Build** holds Builder and Backups.
- **YouTube alerts say what's wrong.** When YouTube's free feeds are down, the Social alerts page now says so at the top of your alerts, with a button to set up the API key, and the error badge is short enough to read.
- **Welcome & goodbye cards.** A new Welcome & goodbye page posts your message with a card when someone joins or leaves, like MEE6 but free and fully yours to design. The card shows their avatar and name over a gradient, a colour or your own background image (with a darken slider). Pick the layout, the font (including a pixel font), the avatar ring and the shadow, and write up to three lines of text, each with its own colour and size. Quick styles give you a head start. {user}, {server}, {count} and more fill in, the welcome can ping the new member, and **Send a test** posts one with your bot as the member. Needs the Server Members Intent turned on for your bot.
- **YouTube API key.** YouTube's free channel feeds have been down for every channel at times, which broke YouTube alerts and the Test button. You can now add a free YouTube Data API key under **Social alerts → Accounts** (the steps are in the app). With a key, checks, **Test** and **Check** go through YouTube's API instead of the feed, and **Include Shorts** still works. The key is checked before it's saved and kept encrypted on your PC. Without a key, the app keeps using the feed.

## 1.0.9 (2026-10-30)

- **Locks are announced.** `/lock`, `/unlock` and the Lock button on the Channels tab now post a card in the channel saying it's locked (or open again) and why, so everyone knows. Raid lockdowns stay quiet.
- **Locks in the logs.** Server logs post when a channel is locked or unlocked, with the moderator, the command and the reason. In the Audit log tab, a lock now reads "Pixel locked #channel" instead of "changed permissions", and actions from slash commands and the mod portal show the moderator who did them, the command as a badge, and the reason on its own line.

## 1.0.8 (2026-10-30)

- **Polls.** A new Polls page (bars in the left rail) posts a question with 2 to 4 answers, each with a server emoji or a standard one. Members vote by reacting, and the bot draws a coloured bar under each answer like Discord's own polls: the bar matches its emoji's colour, or pick your own, and the card colour is yours too. Let members pick one answer or several, and end a poll to show the final results with the winner marked.
- **/poll.** Anyone who can post polls in a channel can run `/poll message emoji1 option1 emoji2 option2` (up to 4 options) in Discord. The emoji boxes suggest the server's own emojis and standard ones as you type. Polls posted this way show up on the Polls page, and their bars fill in while the app is open or in the tray. Press **Turn on** under **Add slash commands** on the Home page again to add it (update your portal first with **Sync fork**).
- **Fixed: YouTube alerts failing with "HTTP 500" or "didn't return this channel's videos".** YouTube's channel feeds often fail for a moment, even for channels that exist. The app now tries again before giving up, **Check** works while the feed is down, and an alert only shows a problem after it has failed for 15 minutes. Videos posted during a failure are still announced when the feed comes back.
- **Fixed:** the "log in with Twitch" warning showed when adding or editing a YouTube alert.

## 1.0.7 (2026-10-30)

- **Reaction roles.** A new Reaction roles page (smiley in the left rail) posts a message members react to, to give themselves roles. Pick any of the server's own emojis or a standard one for each role, write your own message as a card or plain text, and put up to 20 reaction roles on one message. Choose whether members can pick any number of roles, only one, or add-only (for rules or verification). The bot hands roles out while the app is open or in the tray, and catches up on reactions it missed when it starts.

## 1.0.6 (2026-10-30)

- **Social alerts.** A new Social page (megaphone in the left rail) posts in the channel you pick when a YouTube channel uploads or a Twitch channel goes live, with an optional ping and your own message. Paste any YouTube channel's link (no login needed), and use **Log in with Twitch** for Twitch.

## 1.0.5 (2026-10-28)

- **Stays running in the tray.** The close button now hides the app to the tray, so your bots stay online. Quit from the tray icon, or turn this off in Settings.
- **Warnings and case history.** Warn members from the app, and see each member's warnings, timeouts, kicks and bans in their panel. Actions from the app and the slash commands go into the same private `#mod-cases` log.
- **Raid tools.** One-click lockdown of every public channel, pause invites and DMs, and a list of recent joins (new accounts flagged) to ban, kick or time out in bulk.
- **AutoMod manager.** Set up Discord's built-in AutoMod (blocked words, bad words, spam, mass mentions) without leaving the app. Discord enforces it even when the app is closed.
- **Server backups.** Back up roles, channels, permissions and settings by hand or every day, preview what a restore would change, and restore. Nothing is ever deleted by a restore.
- **Server logs.** Joins, leaves, bans, timeouts, role changes, deleted and edited messages and channel changes are posted to a log channel while the app runs.

## 1.0.4 (2026-10-28)

- **Slash commands for mods.** Mods can moderate right in Discord with `/warn`, `/timeout`, `/kick`, `/ban`, `/unban`, `/cases`, `/purge`, `/lock` and `/slowmode`, checked against their own permissions like in the app. Warnings and actions are recorded as numbered cases in a private `#mod-cases` channel. Turn them on from the Home page (needs an up-to-date mod portal).

## 1.0.3 (2026-10-28)

- **Fixed: the installed app could go back to the old version after updating.** On PCs with two copies installed, an update could land in one copy while your shortcut opened the other. Updates now install into the copy you're running, reopen that copy, and fix Start menu and desktop shortcuts that point somewhere else.

## 1.0.2 (2026-10-28)

- **Installer version.** You can now install the app properly (Start menu, desktop shortcut, uninstaller) or keep using the portable exe. Both update themselves.

## 1.0.1 (2026-10-28)

- **Channel permissions.** In the Channels tab, the new **Permissions** button shows every role and member override on a channel, the way Discord does. You can change them, add roles or members, and sync the channel with its category. Mods get a view-only version.
- **Mod access guide on the Home page.** It walks owners through setting up a mod portal. It works out the exact sign-in redirect for you and checks that your portal is running.

## 1.0.0 (2026-10-28)

- **First public release.** Multiple bots with their own pages, server details, members and moderation, channel tools, the server Builder with templates and cloning, Settings with 8 themes and custom colours, logo and name, the update checker, and mod sign-in through a mod portal.
