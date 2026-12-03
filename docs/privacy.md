# FolioBot privacy policy

Effective December 1, 2026

FolioBot for GitHub shows a chat panel on GitHub pages whose README includes a FolioBot link. The hosted demo is available at `https://folio-bot.vercel.app`.

## What the extension sends

When you send a message, the extension sends your question, the previous question when available, and the selected or active project identifier to the FolioBot server connected to that README. Starting with v0.5.0, access to folio-bot.vercel.app is requested at installation. In v0.4.0, you approve the hosted server in the extension options. Other HTTPS FolioBot servers require your approval in the extension options. The extension does not send the page HTML, GitHub cookies, account credentials, private repository files, or browsing history. Your conversation is kept in memory for the current page. Opening Browse projects requests the public project directory from the connected server. The search text used to filter that list stays in your browser.

## How the hosted demo uses data

The FolioBot demo runs on Vercel and searches an index of public project material. If AI generation is used, the demo sends the question and selected public source excerpts to Hugging Face Inference Providers, which routes the request to the configured model provider. Questions can be processed by those providers. Avoid including passwords, tokens, or other personal or confidential information in messages.

The demo uses Upstash Redis for spending controls and shared answer caching. It stores a short-lived rate-limit counter keyed by a hash derived from the request IP, and aggregate usage counters. Completed answers to predefined project questions can be cached for up to 24 hours. The application does not maintain a database of visitor chat transcripts. Hosting and inference providers may process request metadata under their own policies.

FolioBot uses this data to answer questions, throttle requests, and reuse common answers. FolioBot does not sell visitor data or use it for advertising.

## Other FolioBot deployments

Independent project owners can run their own FolioBot server. Messages sent to a server you approve are handled by that server's operator. Review its privacy practices before using it. You can remove an extension's granted site access in your browser's extension settings.

## Contact

For privacy questions about the extension or the hosted demo, email `vismayparekh0398@gmail.com`.
