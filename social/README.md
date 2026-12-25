# Instagram (@workathill)

`posts.json` holds the bio and the queue of posts. The **Instagram posts** workflow checks every hour and publishes each post whose `publishAt` time has passed, once. It does nothing until the repo variable `IG_AUTOPOST` is `on`.

- **Approving posts:** a post can only go out from `main`, so merging a change to `posts.json` approves it. Review the captions and images in the pull request.
- **Late posts:** a post more than 36 hours past its time is skipped, so time-sensitive posts like "new jobs this week" never go out days late.
- **No doubles:** before posting, the workflow checks the account's recent captions and skips anything already there, including posts you made by hand with the same first line.
- **Images:** `node scripts/make-social-images.mjs` renders `assets/social/<id>.jpg` (1080×1350 JPEG) from each post's `card`. The site serves them at `https://workathill.com/assets/social/<id>.jpg`, which is where Instagram fetches them. On a Mac, Chrome is found automatically; elsewhere set `CHROME=/path/to/chrome`.

## Every week, automatically

After the Monday email draft, the **Instagram week** workflow adds that week's two posts (Tuesday: the new jobs; Friday: the spotlight, tip, training pick or Building at Hill project in turn), renders their images and opens a pull request called "Instagram Posts: Week of …".

- **To approve:** read the captions in the pull request and merge it. To change one first, edit it in `social/posts.json` on that branch.
- **While automatic posting is off:** the pull request lists each post's time, caption and alt text, so you can schedule them by hand in Instagram from there. Save the image from the pull request's files.
- **If an issue opens instead of a pull request:** pull requests from Actions are switched off. Either click the link in the issue, or go to *Settings → Actions → General → Workflow permissions* and tick *Allow GitHub Actions to create and approve pull requests*.

## One-time setup

1. **Create the account** in the Instagram app: username `workathill`, name and bio from `profile` in `posts.json`, profile picture `assets/social/profile.jpg`. Then go to *Settings → Account type and tools → Switch to professional account → Business*, with the category *Website*. Put the two links from `profile.links` in the bio links.
2. **Make a Meta developer app.** At developers.facebook.com, sign in, then go to *My Apps → Create app*. Choose the Instagram use case (managing messaging and content on Instagram). In the app, open *Instagram → API setup with Instagram login*. The app can stay in development mode, because it only posts to your own account.
3. **Get a token.** On that same page, under *Generate access tokens*, click *Add account* and log in as @workathill. If Instagram shows a tester invite, accept it. Then click *Generate token* and copy it. It lasts 60 days.
4. **Save it in GitHub.** Go to repo *Settings → Secrets and variables → Actions → New repository secret*. Name it `IG_ACCESS_TOKEN` and paste the token.
5. **Optional, keeps the token alive:** make a fine-grained personal access token with access to this repo only and the permission *Secrets: Read and write*. Save it as the secret `SECRETS_ADMIN_TOKEN`. The workflow then renews the Instagram token every Monday. Without it, repeat step 3 before 60 days are up. The Monday run fails each week as a reminder.
6. **Test it.** Open *Actions → Instagram posts → Run workflow*, keep *dry run* checked, and read the log. It needs `IG_AUTOPOST` set first, so do step 7 first if the run is skipped.
7. **Turn it on.** Go to *Settings → Secrets and variables → Actions → Variables → New repository variable*: `IG_AUTOPOST` = `on`. Set it to `off` to pause all posting.

## Adding posts

Add an entry to `posts` with an `id` of the form `YYYY-MM-DD-short-name`, a `publishAt` time with its offset (`-07:00` for Mountain), a `card` for the image, `alt` text and a `caption` of at most 2,200 characters and 5 hashtags. Run `node scripts/make-social-images.mjs <id>`, then `node --test test/social.test.mjs`, and open a pull request.
