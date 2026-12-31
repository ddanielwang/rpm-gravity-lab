import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const site = join(root, 'dist-site')

// Build the Design SPA (Vite base is './', so it works under /design/).
execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
  cwd: root,
  stdio: 'inherit',
})

rmSync(site, { recursive: true, force: true })
mkdirSync(site, { recursive: true })
cpSync(dist, join(site, 'design'), { recursive: true })
cpSync(join(root, 'measurement', 'web', 'index.html'), join(site, 'index.html'))
cpSync(join(root, 'measurement', 'web', 'favicon.svg'), join(site, 'favicon.svg'))
cpSync(join(root, 'measurement', 'web', 'favicon-r.svg'), join(site, 'favicon-r.svg'))
cpSync(join(root, 'measurement', 'web', 'favicon-r2.svg'), join(site, 'favicon-r2.svg'))
cpSync(join(root, 'measurement', 'web', 'measure'), join(site, 'measure'), { recursive: true })
cpSync(join(root, 'measurement', 'web', 'figures'), join(site, 'figures'), { recursive: true })
cpSync(join(root, 'measurement', 'web', 'robots.txt'), join(site, 'robots.txt'))
cpSync(join(root, 'measurement', 'web', 'sitemap.xml'), join(site, 'sitemap.xml'))

// Vite copies public/ into the design SPA, but files such as Google Search
// Console verification must also be served from the site root.
for (const entry of readdirSync(join(root, 'public'), { withFileTypes: true })) {
  cpSync(join(root, 'public', entry.name), join(site, entry.name), { recursive: entry.isDirectory() })
}

const publicHtml = readdirSync(join(root, 'public')).filter((entry) => entry.endsWith('.html'))

const required = ['index.html', 'design/index.html', 'measure/index.html', 'figures/index.html', 'measure/demo-data.js', 'robots.txt', 'sitemap.xml', ...publicHtml]
const missing = required.filter((entry) => !existsSync(join(site, entry)))
if (missing.length) {
  console.error(`Static site is missing: ${missing.join(', ')}`)
  process.exit(1)
}
console.log(`Built static site at ${site}`)
