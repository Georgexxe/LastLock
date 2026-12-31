import { mkdirSync, writeFileSync } from 'node:fs'
import { exampleFiles } from './exampleFiles'

/** Rewrites the downloadable examples from the same code the app runs. `npm run examples` */
mkdirSync('public/examples', { recursive: true })
for (const [name, text] of Object.entries(exampleFiles())) {
  writeFileSync(`public/examples/${name}`, text)
  console.log(`public/examples/${name}`)
}
