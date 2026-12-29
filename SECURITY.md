# Security

Work At Hill (workathill.com) is a static site built from this repo. It has no logins, no database and no visitor accounts.

## Report a Problem Privately

Please don't open a public issue for a security problem. This repo and its issues are public.

- **On GitHub:** open the repo's **Security** tab and choose **Report a vulnerability**. Only the owner sees the report.
- **Or** use the **Contact Us** form at the bottom of https://workathill.com/ and say it's a security report. We'll reply by email.

Include the page or file, what you found, and how to see it. Please don't test against other people's accounts, and don't send automated traffic at the site or its contact form.

## What Counts

- A way to put a script, link or text on workathill.com that the site didn't mean to show
- A leaked key, token or password in this repo or its history
- A GitHub Actions workflow that outside text can steer, or that has more access than it needs
- Someone posing as Work At Hill (a look-alike site, email or social account)

## Already Known

- GitHub Pages can't send security headers, so HSTS and `frame-ancestors` aren't set. The site sets a Content-Security-Policy and Referrer-Policy in each page instead.
- The Web3Forms key, IndexNow key and Google Analytics ID are public by design. Each one can only do one narrow thing.

## Job Scams

Honest employers never ask you to pay to get a job. Work At Hill never sends job offers and never asks job seekers for money; a message that claims otherwise isn't from us. See "Spotting Job Scams" at https://workathill.com/how-hiring-works/#scams.
