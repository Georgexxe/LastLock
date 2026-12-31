# Deployment

The app is a folder of static files. It needs no server code, database, secret or environment variable.

```sh
npm ci
npm run check
```

Upload the contents of `dist`. All paths are relative, so it works at the root of a domain or in a subfolder.

| Host | Settings |
|---|---|
| Cloudflare Pages or Netlify | Build command `npm run build`, output folder `dist`, Node 24.15 or later in the 24.x line. `public/_headers` adds the response headers. |
| Vercel | Framework preset Vite, output folder `dist`, Node 24.15 or later in the 24.x line. |
| GitHub Pages | Publish the contents of `dist`. Response headers can't be set there. The policy inside the page still applies. |

## After uploading

1. Open the address in a private window, without signing in to anything.
2. Choose **Try a sample**, pick Renekton, and swap their lanes.
3. Open `examples/thursday-scrim.json` from your own disk with **Open a plan**.
4. Open the practice sheet and its print preview.
5. In the browser's network tools, check that every request goes to the site's own address.
6. Repeat step 2 on a phone.

## Taking it down

Remove the site at the host. Plans that a coach saved stay in their own browser and files.
