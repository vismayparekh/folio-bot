# FolioBot for GitHub · Microsoft Edge Add-ons submission

## Upload and availability

- Upload `folio-bot-edge-0.6.0.zip` as the extension package.
- Set visibility to **Public** for the store launch.
- Use **English (United States)**. Upload `folio-bot-edge-logo-300.png` under Extension logo.
- Category: Developer Tools. Website: https://folio-bot.vercel.app/chat
- Support: https://github.com/vismayparekh/folio-bot/issues
- Privacy policy: https://github.com/vismayparekh/folio-bot/blob/main/docs/privacy.md
- Search terms: GitHub README, project chat, developer portfolio, source citations.

## Store description

Ask about a GitHub project while staying on its README. FolioBot opens a chat panel when the repository owner adds a compatible FolioBot link. Ask what the project does, how to run it, or where a feature is implemented. Answers include links to public project documentation or source code when evidence is available.

The hosted FolioBot demo is ready to use after installation. For an independently hosted FolioBot server, approve its address in the extension options. The extension sends the question, previous question when available, and selected project to the server connected to the README. Independent project owners can connect their own FolioBot deployments to their READMEs.

## Privacy and permissions

**Single purpose**

Provide an in-page chat for GitHub READMEs that opt in, with answers linked to public project sources.

**Host access justifications**

- GitHub is used to identify a FolioBot link in rendered README content and display the chat beside it.
- Access to folio-bot.vercel.app lets the background worker load the public project directory and send chat requests to the hosted FolioBot demo after installation.
- Optional HTTPS host access is required because independent projects can deploy FolioBot at different addresses. A visitor explicitly grants access to an individual origin in the extension options. The background worker loads the public directory and sends chat requests to the approved address.
- Localhost is supported for maintainers testing a local FolioBot instance.

**Remote code**

Select **No**. JavaScript executes from the submitted package. The server response is JSON data, and reply text is displayed as text.

**Data usage**

Disclose visitor-entered chat text and project identifiers under the relevant categories in Partner Center. Account for the hosted demo's request metadata and hashed IP-based rate limit. Use the privacy policy above when completing the data disclosures. The publisher should confirm the certification statements apply before submitting.

## Certification testing notes

1. Install FolioBot for GitHub.
2. Visit `https://github.com/vismayparekh` and select **Ask about my projects**.
3. Open **Browse projects**, search for **Quiz-Application**, and select it. Click **Overview** and then ask `Can students submit after the deadline?`.
4. Verify the panel stays on GitHub and links to the quiz submission handler. The selected demo is public and requires no GitHub account, test credentials, or API keys.

[Microsoft submission guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
