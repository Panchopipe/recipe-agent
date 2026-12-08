# 🍳 YouTube Recipe Agent

Turn a YouTube cooking video into a clean, Obsidian-ready markdown recipe, in one of 9 languages.

**Live:** https://recipe-agent-xi.vercel.app (an invite code is required)

---

## What it does

1. You enter an invite code (each code has a limited number of uses).
2. You paste a YouTube link (Shorts work too) or paste a transcript.
3. The app fetches the transcript, asks an AI model to write the recipe in your language, and shows it.
4. You copy it or download it as a `.md` file.

A use is only spent when a recipe is delivered. If something fails, or the video has no recipe, the use is refunded.

## Features

- Invite codes with a use counter (kept in Redis); the owner pays the costs
- URL mode and manual transcript mode
- 9 languages: English, Spanish, Portuguese, French, German, Japanese, Chinese, Arabic, Hindi
- Metric conversions: lbs, oz, fl oz and inches become g, ml and cm (cups, Tbsp and tsp stay)
- Never invents servings, times or quantities that the video does not state
- Copy and Download `.md` buttons; light and dark theme

## Architecture

```
Browser -> Vercel project
  index.html, style.css, app.js     static page
  api/redeem.js    check a code (does not use a use)
  api/recipe.js    reserve a use -> transcript -> AI -> recipe (refund on failure)
  lib/             redis, reservations, transcript, prompt, ai helpers
Upstash Redis      invite-code counters, rate limit, daily cap
RapidAPI           YouTube captions
Vercel AI Gateway  the AI model (set by the MODEL variable)
```

## Safety nets

- 10 attempts per hour per IP address
- A global daily cap (`DAILY_CAP`, default 100 recipes)
- Transcripts are cut at 120,000 characters
- The transcript is treated as untrusted text by the prompt

## Run your own copy

You need accounts at Vercel, RapidAPI (a YouTube captions API) and Upstash Redis (from the Vercel Marketplace).

1. Fork the repo and import it in Vercel, or run `vercel` in the folder.
2. Add Upstash Redis from the Vercel Marketplace (it sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
3. Add `RAPIDAPI_KEY` (mark it Sensitive) and `MODEL` (for example `anthropic/claude-haiku-5.5`).
4. Enable the AI Gateway for the project and add a payment method.
5. Create an invite code in Upstash: `SET code:MYCODE 3`.
6. Optional: `DAILY_CAP` to change the daily limit.

Local checks: `vercel env pull .env.local`, then call the handlers directly with Node (`vercel dev` is not required).

## Limitations

- Videos without captions need the pasted-transcript mode.
- Very long videos are truncated.
- The RapidAPI Basic plan allows 500 requests a month.
- Translation quality depends on the model.

## License

MIT

Built with [Claude](https://claude.ai) by Anthropic.
