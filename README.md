# 0xSnickers Website

Personal website and logbook for 0xSnickers.

![GitHub stars](https://img.shields.io/github/stars/0xSnickers/0xsnickers-website?style=social)
![GitHub forks](https://img.shields.io/github/forks/0xSnickers/0xsnickers-website?style=social)
![GitHub license](https://img.shields.io/github/license/0xSnickers/0xsnickers-website)

## Overview

This repository contains the 0xSnickers personal website, project showcase, and MDX-powered logbook.

The public site is built with Next.js App Router. The `/docs` area is powered by Fumadocs and is used as a daily/technical logbook with categories such as daily notes, frontend, backend, and Solidity.

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS v4
- Fumadocs MDX
- Framer Motion
- Lucide React

## Local Development

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

Build the production app:

```bash
npm run build
```


## Logbook Content

Fumadocs content lives in:

```text
content/docs/
```

Current top-level logbook categories:

```text
content/docs/daily/
content/docs/frontend/
content/docs/backend/
content/docs/solidity/
```

Add a new MDX page under the relevant category and update that category's `meta.json` to control sidebar ordering.

Example:

```text
content/docs/daily/5-29.mdx
content/docs/daily/meta.json
```

## Notes Admin

Open `/admin/login` to sign in with the existing Supabase author account. The
protected pages live at `/admin/notes`, `/admin/notes/new`, and
`/admin/notes/edit/...`.

Required Production environment variables in Vercel:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NOTES_AUTHOR_ID`: the existing author's user ID; the account must also have
  trusted `app_metadata.notes_author = true`.
- `PROJECT_GITHUB_TOKEN`: a fine-grained token scoped to this repository with
  Contents read/write access. Metadata read access is added by GitHub.

Saving writes MDX files to `notes-draft`. Publishing merges the draft branch into
`main`, which triggers Vercel's Git deployment. Public content updates when the
Production deployment becomes Ready. Local code that has not been committed and
pushed is not included in that deployment.

Updating permissions on an existing GitHub token keeps its value unchanged, so
Vercel does not need a replacement value. Regenerating or replacing the token
requires updating the variable and deploying again. Vercel environment changes
apply to new deployments.

For initial local account setup only, populate `.env.local`, including the
server-only `SUPABASE_SERVICE_ROLE_KEY`, then run `npm run notes:setup`. Existing
authors are reused without changing their password. Keep private keys on the
server and out of the browser bundle.

## Deployment

Production runs on Vercel at https://0xsnickers.lol via GitHub Git Integration
on the `main` branch. Use the connected Git project's `main` deployment and
Production domain to verify a release.

Automatic deployments for the `notes-draft` branch are disabled in
`vercel.json`, so saving note drafts does not trigger Preview deployments.
Merging `notes-draft` into `main` via `/admin/notes` triggers a Vercel
Production deployment.

## License

MIT
