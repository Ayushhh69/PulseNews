# PulseNews — Smart News Aggregator

A production-grade React Native CLI news aggregator app built with TypeScript, Redux Toolkit, and no third-party UI libraries. Fetches articles from multiple APIs (NewsAPI + GNews), supports offline bookmarks, infinite scrolling, dark mode, and read history.

## Features

### Core
- **Home Feed** — Browse top headlines with category filters (General, Business, Tech, Science, Health, Sports, Entertainment)
- **Infinite Scrolling** — Load more articles as you scroll with optimized FlatList
- **Pull-to-Refresh** — Swipe down to fetch latest news
- **Search** — Debounced search across both APIs with recent search history
- **Article Detail** — Full article view with bookmark, share, and open in browser
- **Offline Bookmarks** — Save articles for offline reading with redux-persist

### Bonus
- **Dark Mode** — System detection + manual toggle (light/dark/system)
- **Read History** — Visual indicator for previously read articles
- **Recently Viewed Cache** — Last 20 viewed articles cached
- **In-app "Latest" banner** — Announces the newest article while the app is open (also the fallback where push notifications are not set up)
- **Resume Position** — Restores category and scroll position on restart

### Added features (see [Feature Guide](#feature-guide))
- **AI summaries** — Three bullet points on the article page, written by Claude through a serverless function
- **Story clustering** — One card per story with "N sources"
- **Push notifications** — Per followed topic: Firebase Cloud Messaging on Android, the Notifications API on the web
- **Follow topics / mute sources** — A "For you" feed, and publishers hidden everywhere
- **Listen mode** — Text-to-speech with a play queue
- **Offline reading** — Saving an article stores its full text and lead image on the device
- **Android home-screen widget** — Top headlines, one tap to the article
- **Region and language** — Country and language for headlines and search

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React Native CLI (no Expo) |
| Language | TypeScript |
| State Management | Redux Toolkit + redux-persist |
| Storage | AsyncStorage |
| Networking | Axios |
| Navigation | React Navigation (Native Stack + Bottom Tabs) |
| UI | Core React Native components only |

## Architecture

```
src/
├── api/              # API service layer (NewsAPI, GNews, Aggregator, summary and reader clients)
├── components/       # Reusable UI components (ArticleCard, CategoryFilter, etc.)
├── constants/        # Config, colors, categories
├── hooks/            # Custom hooks (useDebounce, useTheme, typed Redux hooks)
├── navigation/       # React Navigation setup (Stacks + Tabs)
├── screens/          # Screen components (Home, For you, Search, Bookmarks, ArticleDetail)
├── services/         # Platform services behind interfaces (speech, listen, notifications, widget)
├── store/            # Redux store, slices, root reducer
├── types/            # TypeScript interfaces
└── utils/            # Utilities (deduplication and clustering, personalization, offline budget)

api/                  # Vercel serverless functions
├── proxy.js          # Forwards to NewsAPI / GNews and adds the key
├── summarize.js      # AI summaries (Claude)
├── reader.js         # Readable text of an article page, for offline reading
└── _lib/             # Shared helpers (not deployed as functions)

android/app/src/main/java/com/pulsenews/
├── PulsePackage.kt   # Registers the app's own native modules
├── PulseSpeechModule.kt, PulseMessagingModule.kt, PulseWidgetModule.kt
├── push/             # Topic messaging interface (Firebase part in src/firebase/java)
└── widget/           # Home-screen widget
```

## Key Technical Decisions

### 1. Dual API Aggregation
Both NewsAPI and GNews are fetched in parallel via `Promise.allSettled`. If one fails, the app gracefully degrades to show results from the other. Articles are deduplicated by URL and title similarity.

### 2. Selective Persistence
Persisted: `bookmarks`, `settings` (including region, language and the feature switches), `history`, the recent searches of `search`, `preferences` (followed topics, muted sources, notification state), `summaries` (AI summaries by article URL, capped at 150) and `offline` (the index of offline copies; the text and images are under their own storage keys). Not persisted: `news`, `forYou` and search results, which are fetched fresh on launch, and `listen`, which is what is being read aloud right now.

### 3. FlatList Performance
- `React.memo` with custom comparator on `ArticleCard`
- `useCallback` for all FlatList handlers
- `removeClippedSubviews`, `maxToRenderPerBatch(10)`, `windowSize(5)`
- `onScrollToIndexFailed` graceful fallback

### 4. Debounced Search
Search input is debounced (300ms) to prevent excessive API calls. Results use the same infinite scroll pattern as the home feed.

### 5. App Lifecycle
`AppState` listener handles foreground/background transitions. State is automatically persisted by redux-persist on background.

## Setup & Run

### Prerequisites
- Node.js 22.11+
- JDK 17
- Android Studio with SDK
- `ANDROID_HOME` and `JAVA_HOME` environment variables

### Install
```bash
cd PulseNews
npm install
```

### Configure API Keys

> **Security note — rotate the old keys.** Earlier commits of this repository
> contained real NewsAPI and GNews keys in `src/constants/config.ts`. Removing
> them from the source does not remove them from git history, so treat both as
> compromised: revoke/regenerate them in the [NewsAPI](https://newsapi.org/account)
> and [GNews](https://gnews.io/dashboard) dashboards, then put the **new** keys
> in the Vercel project's environment variables (below). Never commit a key.

The app itself holds no API keys. Every request goes through serverless
functions in `api/`, which read their keys from environment variables on
the server:

| Variable | Used by | Required | Where to get it |
|----------|---------|----------|-----------------|
| `NEWSAPI_KEY` | `api/proxy.js` | Yes | https://newsapi.org/register |
| `GNEWS_KEY` | `api/proxy.js` | Yes | https://gnews.io/register |
| `ANTHROPIC_API_KEY` | `api/summarize.js` | Only for AI summaries | https://platform.claude.com (API keys) |

`api/proxy.js` only forwards to `newsapi.org` and `gnews.io`.
`api/reader.js` (offline reading) needs no key. Without
`ANTHROPIC_API_KEY` everything else works and article pages say that
summaries are unavailable. Summaries are billed to that Anthropic account
per request; the function caches answers and limits each client to 20
requests a minute.

- **Production (Vercel):** Project → Settings → Environment Variables → add
  them, then redeploy. Until one is set, the function that needs it answers
  500 with the name of the missing variable.
- **Local web development:** `cp .env.example .env` and fill in the values.
  `npm run web` runs the same functions locally (`/api/proxy`,
  `/api/summarize`, `/api/reader`) and reads the keys from `.env` (which is
  gitignored).
- **Android / iOS:** the app calls the deployed proxy at
  `API_CONFIG.PROXY_BASE_URL` in `src/constants/config.ts`
  (default `https://pulse-news-lac.vercel.app`). Point it at your own
  deployment if you fork the project. The summary and reader functions are
  called at the same address, so the deployment must include them.
- **Push notifications (optional, Android):** need a Firebase project and
  `android/app/google-services.json`; see
  [Push notifications](#3-push-notifications-per-followed-topic). Without
  the file the app builds and runs as before.

### Run
```bash
npx react-native run-android   # Android
npm run web                     # Web (Vite), http://localhost:5173
```

### Checks
```bash
npm run lint
npx tsc --noEmit
npm test
npm run build:web
```
The same checks run in GitHub Actions (`.github/workflows/ci.yml`) on every push and pull request.

## Feature Guide

Eight features added on top of the core app. Each has its logic covered by
Jest tests in `__tests__/` (named in each section).

### 1. AI summaries

A three-bullet summary at the top of the article page, written by Claude.

- **Server:** `api/summarize.js` — `GET /api/summarize?url=&title=&source=&text=`.
  Uses the official `@anthropic-ai/sdk` with the model `claude-haiku-5-5`
  (fast and inexpensive) and a JSON schema that forces exactly three bullets.
  It reads `ANTHROPIC_API_KEY` from the server environment; when the variable
  is missing it answers `500` naming it, and the app shows one quiet line,
  "Summaries are unavailable right now."
- **Safety:** GET/OPTIONS only with the same CORS headers as the proxy; the
  article text is fenced as untrusted data in the prompt (instructions inside
  it are not followed, tag look-alikes are defused); input is capped (title
  300, source 100, text 4000 characters, shorter than 80 is refused); 20
  requests a minute per client address.
- **Caching:** the response carries `Cache-Control: public, s-maxage=86400,
  stale-while-revalidate=604800`, so Vercel's edge serves repeats; the
  function also remembers recent answers in memory; the app keeps up to 150
  summaries by article URL in the persisted `summaries` slice, so an article
  opened twice is summarised once.
- **Settings:** Settings → AI summaries (on by default). When on, the
  headline and the text the app has are sent to the summary function.
- **Local dev:** `npm run web` serves `/api/summarize` from the same file and
  reads `ANTHROPIC_API_KEY` from `.env`.
- **Tests:** `summarize.test.js`, `summaryClient.test.ts`.

### 2. Story clustering

Articles about the same story from different publishers become one card
showing "N sources"; pressing it lists every source.

- `src/utils/deduplication.ts`: `titleSimilarity` (overlap of title words
  after stop-word removal and light stemming), `isSameStory` (similarity of
  0.5 or more and published within 48 hours) and `clusterArticles`.
- Titles are compared by their words in any script. A title with no Latin
  letters is compared by its own words and is never treated as "empty" (an
  earlier bug made all such titles duplicates of each other).
- Clustering is greedy against each cluster's lead article in feed order, so
  appending a page by infinite scroll only adds to existing clusters or
  starts new ones; cards already on screen keep their place.
- Exact duplicates (same URL, or a similar title from the same publisher)
  are still removed; a similar title from a *different* publisher is now
  kept as another source of the story.
- **Tests:** `clustering.test.ts`, `deduplication.test.ts`.

### 3. Push notifications (per followed topic)

Notifications sit behind one interface,
`src/services/notifications/notificationService.ts`, with three kinds:

| Kind | Where | What happens |
|------|-------|--------------|
| `fcm` | Android built with a Firebase project | Each followed topic is a Firebase Cloud Messaging topic subscription. Firebase delivers and shows notifications, app open or closed. |
| `web` | Browsers with the Notifications API | No push server: while the app is open in a tab it checks the followed topics about every 30 minutes and shows a system notification for new matching articles. |
| `in-app` | Everything else, including Android built **without** `google-services.json` | Nothing is delivered outside the app. The existing "Latest" banner on the home screen announces new articles. |

Permission is requested only when the reader presses **Settings →
Notifications → Turn on notifications**; nothing asks at startup.

**The app builds and runs with no Firebase project.** In
`android/app/build.gradle` the Google services plugin, the Firebase
libraries and the one source file that uses them
(`android/app/src/firebase/java/.../FirebaseTopics.kt`) are part of the
build only if `android/app/google-services.json` exists.

#### Firebase setup (owner, once)

1. In the [Firebase console](https://console.firebase.google.com) create a
   project (Analytics is not needed).
2. Add an **Android app** with package name `com.pulsenews`.
3. Download `google-services.json` and put it at
   `android/app/google-services.json`. (Decide whether to commit it; it holds
   project identifiers, not a server secret.)
4. Rebuild: `npx react-native run-android`. Settings → Notifications now
   offers "Turn on notifications".
5. Never put the Firebase **service-account key** in the app or the repo; it
   is only for whatever sends the messages.

#### Topic names

A followed topic maps to the FCM topic `pulse-topic-` + the lower-cased
topic, percent-encoded (`encodeURIComponent`, plus `! ' ( ) *` encoded):

| Followed topic | FCM topic |
|----------------|-----------|
| `AI` | `pulse-topic-ai` |
| `Climate change` | `pulse-topic-climate%20change` |
| `ИИ` | `pulse-topic-%D0%B8%D0%B8` |

The function is `topicToFcmName` in `src/services/notifications/topics.ts`.

#### Sending a notification

Nothing in this repository sends notifications; a sender has to be run by
the owner (a scheduled job, or by hand). With the Firebase HTTP v1 API:

```bash
# ACCESS_TOKEN: an OAuth token for the project's service account, e.g.
#   gcloud auth application-default print-access-token
curl -X POST "https://fcm.googleapis.com/v1/projects/YOUR_PROJECT_ID/messages:send" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "message": {
      "topic": "pulse-topic-climate%20change",
      "notification": { "title": "Headline of the article", "body": "Publisher name" },
      "data": {
        "url": "https://publisher.example.com/the-article",
        "title": "Headline of the article",
        "source": "Publisher name"
      }
    }
  }'
```

The `notification` part is what Android shows. The `data` part is what the
app reads when the notification is tapped: with an https `url` and a
`title` it opens that article (optional: `description`, `image`,
`publishedAt`). The Firebase console's "Send test message" can also target a
topic.

**Not verified:** real delivery has not been tested (no Firebase project
existed when this was written), and the Android code was not compiled.

- **Tests:** `notifications.test.ts` (topic names, subscription syncing and
  retry, permission only on request, the web check, the in-app fallback).

### 4. Follow topics and mute sources

- **For you** tab: a feed built from the keywords and topics you follow (an
  OR search across both services, in the chosen edition). The topics are
  persisted (`preferences` slice); the feed itself is fetched on launch.
- **Muted sources:** articles from muted publishers are hidden in the home
  feed, For you, search, story clusters and the Android widget.
- **Manage:** Settings → "Topics you follow" and "Muted sources".
- **Quick actions:** at the foot of an article, "Follow <topic>" suggestions
  taken from the headline, and "Mute <publisher>".
- GNews limits a query to 200 characters, so very long topic lists are
  trimmed to what fits; the screen says which topics were left out.
- **Tests:** `personalization.test.ts`.

### 5. Listen mode

Reads an article aloud, with pause, resume, stop and a queue.

- **Listen** on an article reads the headline, the publisher and the text
  (the full offline text for a saved article, otherwise what the news
  service supplied). **Listen** next to Refresh on Home and For you reads
  the feed in order ("listen to my feed", up to 20 articles).
- A bar next to the tab bar shows what is playing with Pause/Resume, Next
  and Stop. Nothing ever plays without a press, the bar does not animate,
  and changes are announced through a polite live region.
- One interface (`src/services/speech/speechEngine.ts`), three engines: the
  browser's **Web Speech API** on the web; on Android a small native module
  (`PulseSpeechModule.kt`) over Android's built-in `TextToSpeech`; a no-op
  engine elsewhere (iOS in this project), where the Listen buttons are not
  shown.
- No TTS library is used on Android: `react-native-tts` was tried and
  removed because its Gradle file still uses `jcenter()`, which the Gradle
  version of this project no longer has.
- Text is spoken in sentence-sized chunks; pausing resumes at the start of
  the interrupted sentence. The voice follows the chosen language.
- **Tests:** `listen.test.ts`.

### 6. Offline reading

Saving an article stores its readable text and lead image on the device.

- **Server:** `api/reader.js` — `GET /api/reader?url=` fetches the
  publisher's page and returns `{ url, title, siteName, text, wordCount,
  truncated }`: plain text only. It needs no key.
- **Fetch safety** (`api/_lib/safeFetch.js`): https only; no user name,
  password or port; no IP-address or internal host names; the host is
  resolved first and refused if *any* address is private, loopback,
  link-local or otherwise non-public (IPv4 and IPv6); the connection is
  pinned to the address that was checked; redirects are followed by hand, at
  most 4, each one checked the same way; only `text/html` or XHTML is
  accepted; at most 2 MB (after decompression) and 8 seconds; 30 requests a
  minute per client address; answers are cached at the edge for a day.
- **Extraction** (`api/_lib/extract.js`): the page's JSON-LD `articleBody`
  when present, otherwise the paragraphs of `<article>`/`<main>`/`<body>`
  without navigation, forms, captions and link lists. Pages that render
  their text with JavaScript or sit behind a paywall yield nothing.
- **On the device:** the text and the image (a data URI) are stored under
  their own AsyncStorage keys, never sent anywhere; the persisted `offline`
  slice keeps only the index (sizes and states). The article page shows the
  saved text with "Text from <publisher>" and the link to the original.
- **Fallback:** if the page cannot be read, the article keeps its
  description with the note "Full text unavailable: …".
- **Storage cap:** about 3.5 MB / 60 articles on Android and 2 MB / 40 on
  the web (AsyncStorage holds 6 MB on Android by default; browsers about 5 MB).
  Over the cap, the copies saved longest ago are removed first; the articles
  themselves stay saved. Images over 300 KB (150 KB on the web) are not
  stored, and on the web an image is only stored when its host allows
  cross-origin reads.
- **Settings:** Settings → Offline reading (on/off, space used, "Remove
  offline copies").
- **Tests:** `reader.test.js` (URL and address rules, redirects, size, time
  and type limits, extraction, the function), `offline.test.ts` (eviction,
  saving, un-saving, fallback).

### 7. Android home-screen widget

"Top headlines": up to three headlines from the feed the app last loaded.

- Add it from the launcher's widget list (PulseNews → Top headlines).
- A tap on a headline opens that article in the app; a tap elsewhere opens
  the app.
- **Data:** the widget never uses the network. When the General feed loads
  or refreshes (and when a source is muted), the app writes the headlines to
  SharedPreferences through the `PulseWidget` native module and the widget
  redraws. Android also redraws it every 30 minutes
  (`updatePeriodMillis`), which keeps the relative times current. New
  headlines appear when the app is next opened.
- **Files:** `android/app/src/main/java/com/pulsenews/widget/`,
  `PulseWidgetModule.kt`, `res/layout/widget_headlines.xml`,
  `res/xml/headlines_widget_info.xml`; JavaScript in
  `src/services/widget/widgetBridge.ts` and `src/store/widgetSync.ts`.
- **Not verified:** the Android code was written without an Android SDK or
  JDK on the machine and has not been compiled or run.
- **Tests:** `widget.test.ts` (payload, links, the bridge).

### 8. Region and language

Settings → "Region and language" chooses the country and language of
headlines and search. The choice is persisted and is part of every cache
key (`src/utils/cacheKeys.ts`), so lists loaded for one edition are never
shown or merged as another's.

| | NewsAPI | GNews |
|--|---------|-------|
| Headlines | `country` — only `us` is documented, and there is no language parameter, so NewsAPI is asked only for United States + English | `country` (37 values) and `lang` (26 values) |
| Search | `language` (14 values); no country | `lang` and `country` |
| Category | `category` | `category` |

When NewsAPI cannot serve the chosen edition it is skipped rather than
asked for the wrong news, and the feed says it is showing GNews only.
Choosing a country also sets that country's main language, which can then
be changed.

- **Tests:** `regions.test.ts`, `serviceParams.test.ts`,
  `editionSlices.test.ts`, `newsAggregator.test.ts`.

## Product pass (25 December 2026)

What was added on top of the eight features above. Everything here stores its data on the device only.

- **First run and personalisation.** A first screen asks which topics to follow (skipped for existing readers and for deep links). Muted keywords join muted sources (Settings, Topics and filters). Saved searches can be followed like a topic.
- **Daily briefing.** `/briefing`: top headlines plus up to three stories for each followed topic, offered on Today from the time set in Settings (default 07:00). In-app only; it makes no requests of its own.
- **Lists and notes.** Saved articles can go on named lists with a note each; a list exports as Markdown or plain text (Saved, Lists).
- **Search.** Sort (newest, oldest, most relevant), a published range sent to the services as `from`, saved searches.
- **Caching and the request budget.** The proxy (`api/proxy.js`, `api/_lib/newsCache.js`) keeps answers 15 minutes for headlines and 30 for search, serves an older copy for up to 24 hours when a service fails (`X-Pulse-Cache: HIT | MISS | STALE`), and joins identical requests in flight. The client (`src/api/requestCache.ts`) keeps answers 10 minutes (feed) and 15 (search), stores page one of the last 24 requests for 7 days as an offline fallback, and joins requests too. Each service allows 100 requests a day on its free plan. With the proxy cache a distinct request (a category and page, or a search) reaches a service at most once in 15 minutes (headlines) or 30 minutes (search), whatever the number of readers, so 100 a day covers about 100 distinct loads: enough for one reader or a small demo, not for a public audience browsing every category all day (seven categories kept warm around the clock would need 672). On Vercel the in-memory cache lasts only as long as a warm function instance; the `Vercel-CDN-Cache-Control` header asks the CDN to hold answers for the same lifetimes.
- **Offline.** An offline bar, the last feed and saved articles readable with no connection, and on the web a service worker (`public/sw.js`) that keeps the app shell and up to 40 seen pictures. Installable (`public/manifest.webmanifest`).
- **Reading options.** Hide read stories, text only (no pictures), text size.
- **Your data.** Export and bring back everything as one JSON file (Settings, Your data).
- **Web.** Each screen has an address (`/`, `/briefing`, `/for-you`, `/search`, `/saved`, `/settings`, `/settings/<page>`; `vercel.json` rewrites them to the app) and keyboard shortcuts (`j`/`k`, `/`, `1` to `4`, `s`, `Esc`).
- **Privacy and sources pages** in Settings.

### Stored state

redux-persist key `pulse_root`, version 2 (`src/store/migrations.ts`). Unversioned stores from earlier builds are migrated on launch: to version 1 (every slice present and well-formed), then to version 2 (muted keywords, saved searches, briefing time, reading options, lists).

### Terms of the news services (check before publishing)

- **NewsAPI, Developer plan:** development and testing only; its terms do not allow a staging or production deployment. Articles are delayed 24 hours and content is cut to 200 characters. A public release needs a paid plan.
- **GNews, free plan:** non-commercial use only, 100 requests a day, 10 articles a request, 12 hour delay. Attribution is appreciated, not required; reasonable caching is permitted.
- The app names the publisher and the supplying service on every article and links to the publisher for the full text.

### Design

The interface follows the Hallmark theme "Dose" applied by intent to React Native styles: tokens in `src/constants/colors.ts` (hex, with the oklch source beside each), mirrored as CSS variables in `index.html`. Two faces (Schibsted Grotesk for headlines, Instrument Sans for everything else), one green, hairline rules, no cards.

## Improvements With More Time

1. **WebView Article Reader** — In-app article reading instead of opening browser
2. **Image Caching** — Use react-native-fast-image for efficient image loading
3. **Unit Tests** — Jest + React Testing Library for component and Redux tests
4. **E2E Tests** — Detox for end-to-end testing
5. **Error Boundary** — React error boundaries for graceful crash recovery
6. **Analytics** — Track user engagement patterns
7. **Notification sender** — A scheduled job that sends FCM topic messages for new articles (the app only subscribes)
8. **Localization** — Multi-language support with i18n
